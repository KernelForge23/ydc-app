import { z } from "zod";
import { generate } from "../ai/gemini";
import { numbersIn } from "./find-event";
import type { Action, RippleLink, RippleRequest, Source } from "./types";

const MOST_ACTIONS = 3;
const ENOUGH_ACTIONS = 2;
const MAX_LENGTH = 160;
const MIN_LENGTH = 20;

const SYSTEM = `You suggest what a small business owner could do this week.
Use only the links in the input. Name the ids of the links each action relies on.
Write 2 or 3 actions. Each is one sentence that starts with a verb, ${MAX_LENGTH} characters at most.
Make each one small, cheap and possible to undo: ask, compare, check, or plan.
Be specific: name the product, and who to ask or what to look at.
Name a product only if a link you name is about that same product. A tax cut on one product
says nothing about another.
Each action must do something different, with a different person or product where possible.
Write the way you would say it to a busy shop owner, in short everyday words. No business
jargon, and never use the words link, claim, limited or disputed. In a clothes shop, a good
action would be: "Ask your cloth supplier to hold today's price for one more month."
For a disputed or limited link, suggest checking before spending money.
If a quote names a tax cut or a lower price, one action should help the owner benefit from it.
Never promise a result, never write "will rise", and never mention shares or investing.
Do not state a number unless it is in the input.`;

const actionsShape = z.object({
  actions: z.array(z.object({ text: z.string(), linkIds: z.array(z.string()) })),
});
type Suggested = z.infer<typeof actionsShape>["actions"][number];

/**
 * The links an action may rely on: each has evidence, and so does every step of at least
 * one path from the event to it. After an unproven link the chain is broken.
 */
export function usableLinks(links: RippleLink[], eventId: string): RippleLink[] {
  const proven = links.filter(({ status }) => status !== "unproven" && status !== "checking");
  const reached = new Set([eventId]);
  for (const id of reached) {
    // A set also visits what is added to it on the way.
    for (const link of proven) if (link.from === id) reached.add(link.to);
  }
  return proven.filter(({ from }) => reached.has(from));
}

export interface WriteActionsOptions {
  signal?: AbortSignal;
}

/** Up to 3 suggestions that rest on usable links only. It may give fewer, or none. */
export async function writeActions(
  request: RippleRequest,
  links: RippleLink[],
  sources: Source[],
  { signal }: WriteActionsOptions = {},
): Promise<Action[]> {
  if (links.length === 0) return [];
  const source = new Map(sources.map((item) => [item.id, item]));
  // Short ids, because a model can miscopy a long one.
  const facts = links.map(({ claim, status, evidence }, index) => ({
    id: `link${index + 1}`,
    claim,
    label: status,
    quotes: evidence.map(({ sourceId, quote, stance }) => ({
      stance,
      quote,
      publisher: source.get(sourceId)?.publisher,
      date: source.get(sourceId)?.publishedAt,
    })),
  }));
  const input = {
    business: request.businessType,
    city: request.city,
    buys: request.purchases,
    event: request.event,
    links: facts,
  };
  const ask = async (system: string, alreadyWritten: string[] = []) =>
    (await generate({ system, input: { ...input, alreadyWritten }, schema: actionsShape, signal, timeoutMs: 15_000 })).actions;

  const first = keepGood(await ask(SYSTEM), links, request);
  if (first.length >= ENOUGH_ACTIONS) return first;
  try {
    const more = await ask(
      `${SYSTEM}\nYour last answer broke some of these rules. Follow every rule this time, and give\nadvice that is different from the actions in "alreadyWritten".`,
      first.map(({ text }) => text),
    );
    return keepGood([...first, ...more], links, request);
  } catch (error) {
    // One good action is still worth showing.
    if (signal?.aborted || first.length === 0) throw error;
    return first;
  }
}

const PROMISE =
  /\b(?:will|won't|shall)\s+(?:\w+\s+){0,2}(?:rise|increase|climb|jump|surge|soar|fall|drop|decrease|save|cost|be (?:higher|lower|cheaper))\b|\bguarantee|\bcertain(?:ly)? to\b/i;
const INVESTING = /\bshares\b|\bshare prices?\b|\binvest|\bstock (?:market|exchange)|\bmutual fund|\bfutures\b|\bsecurities\b|\bcrypto/i;
const SPENDING =
  /^(?:buy|order|purchase|stock up|pay|lock in|sign|raise|hire)\b|\b(?:buy|order|stock up)\b.*\b(?:extra|now|today)\b/i;
/** Our own labels mean nothing to the reader. */
const JARGON = /\b(?:disputed|unproven|links?|claims?)\b/i;
const ADDRESS = /https?:|www\.|\S@\S/i;

/** The model's word is never enough: code drops every action that breaks a rule. */
function keepGood(suggested: (Suggested | Action)[], links: RippleLink[], request: RippleRequest): Action[] {
  const products = productWords(request.purchases.join(" "));
  const kept: Action[] = [];
  for (const { text: raw, linkIds } of suggested) {
    const text = raw.replace(/\s+/g, " ").trim();
    const named = linkIds.map(
      (id) => links.find((link) => link.id === id) ?? links[Number(id.trim().match(/^link([1-9]\d?)$/)?.[1]) - 1],
    );
    // One unknown id means the model lost track, so the whole action goes.
    if (named.length === 0 || named.some((link) => !link)) continue;
    if (text.length < MIN_LENGTH || text.length > MAX_LENGTH) continue;
    if (JARGON.test(text) || PROMISE.test(text) || INVESTING.test(text) || ADDRESS.test(text)) continue;
    if (SPENDING.test(text) && named.some(({ status }) => status !== "supported")) continue;
    // What the action says must come from the links it names, not from the others.
    const facts = named.flatMap(({ claim, evidence }) => [claim, ...evidence.map(({ quote }) => quote)]).join(" ");
    const numbers = new Set(numbersIn(`${facts} ${request.event}`));
    if (!numbersIn(text).every((number) => numbers.has(number))) continue;
    const covered = productWords(facts);
    if ([...productWords(text)].some((word) => products.has(word) && !covered.has(word))) continue;
    if (kept.some((other) => isAlike(other.text, text))) continue;
    kept.push({ id: `a-${kept.length + 1}`, text, linkIds: [...new Set(named.map(({ id }) => id))] });
    if (kept.length === MOST_ACTIONS) break;
  }
  return kept;
}

/** True when half of the shorter action's words are in the other one: the same advice again. */
function isAlike(a: string, b: string): boolean {
  const [wordsA, wordsB] = [productWords(a), productWords(b)];
  return wordsA.intersection(wordsB).size >= Math.min(wordsA.size, wordsB.size) / 2;
}

/** The first letters of each longer word, so that "oil" and "oils" or "cake" and "cakes" match. */
const productWords = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? []).filter((word) => word !== "and").map((word) => word.replace(/s$/, "").slice(0, 7)));
