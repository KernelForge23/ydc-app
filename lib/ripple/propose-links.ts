import { z } from "zod";
import { AiError, generate } from "../ai/gemini";
import { StopRun } from "./find-event";
import { shorten } from "./text";
import type { RippleLink, RippleNode, RippleRequest } from "./types";

export const MAX_LINKS = 12;
const MAX_LABEL = 60;
const MAX_CLAIM = 200;
const MAX_QUERY = 150;

const SYSTEM = `You map how a news event could affect one small business.
First think about each purchase in turn: what it is made from, where it comes from and how it
is shipped or powered. Then connect the event to it through the most direct real-world route.
Follow what changes prices, taxes or supply, not protests, politics or opinions.
Boxes:
- The event already exists with key "event" at level 0. Do not create it.
- The level of a box is its number of steps from the event: 1, 2 or 3.
- Each affected purchase gets its own box of kind "impact". Its label starts with "Your" and
  names the purchase, such as "Your flour costs". It is always the end of a route, at
  whichever level the route ends. All other boxes have kind "effect".
- Give each purchase the shortest route that is still true. One step is fine when the event
  is about the purchase itself, such as its price, its tax or its supply.
- Add a box in the middle only for a different thing that newspapers report on its own, such
  as crude oil prices, sea freight rates, an import duty or a harvest.
- Never add a middle box that only repeats the event or the purchase, such as "New tax rules"
  after a tax change, or "Wholesale petrol prices" before "Your petrol costs". Never use vague
  boxes, such as "Supply chain costs", "Compliance costs", "Your expenses" or "Your profits".
- Leave out a purchase when its connection to the event is only a guess. Keep the ones that a
  business newspaper has probably written about.
- If that leaves fewer than 3 links, add another real route to the same purchase, through
  something else that newspapers report, such as the harvest, stocks or an export rule.
- A label names a thing that can go up or down, such as "Freight costs", not "Freight
  costs rise". It has at most 5 words, in plain English.
Links:
- A link always goes from one level to the next one: 0 to 1, 1 to 2, or 2 to 3.
- Every box must be reachable from the event, and every route must end at a "Your" box.
- Aim for 5 to 8 links, and never more than ${MAX_LINKS}. Fewer true links are better than more.
- Each claim is one short sentence that says how the cause leads to the effect. It is about
  the same two things as the labels of its boxes. Write "may", never "will".
- Do not state numbers, prices or dates. We look for evidence later.
Searches:
- For each link write two web searches of 4 to 9 words that could find a news report or an
  official notice about it. Write each one like the headline of that report: what changed,
  the product, and what happened to its price or supply because of it.
  Good: "sugar mills raise prices after export ban", "cement prices rise as coal gets costlier
  India", "import duty cut on cotton lowers yarn prices".
- Both searches name the cause. A search for a price alone, such as "sugar price India", finds
  only shops and price lists, never the reason.
- Search for what the news says happened: a cut when prices may fall, a hike when they may rise.
- "secondQuery" is another headline for the same link, in different words: use a more common
  name for the product or its raw material, or name who acts, such as makers, dealers,
  importers or the government.
- Name India or the state when it matters. Name the city only for things with a city price,
  such as fuel, vegetables or milk.
- Never write a question, never use impact, effect, affect, influence, trend, update or
  correlation, and never name the business, because nobody reports on that.`;

const proposalShape = z.object({
  nodes: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      level: z.number(),
      direction: z.enum(["up", "down", "unclear"]),
      kind: z.enum(["effect", "impact"]),
    }),
  ),
  links: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      claim: z.string(),
      query: z.string(),
      secondQuery: z.string(),
    }),
  ),
});
export type Proposal = z.infer<typeof proposalShape>;

export interface ProposedMap {
  /** The event first, then level by level. */
  nodes: RippleNode[];
  /** Every link is "checking". Nothing here is proven yet. */
  links: RippleLink[];
  /** The web search for each link id. For the engine only. */
  queries: Map<string, string>;
  /** Other words to search for, when the first search proves nothing. */
  secondQueries: Map<string, string>;
}

/** The second attempt is shorter, so that a slow day still leaves time for the evidence. */
const ATTEMPT_LIMITS_MS = [25_000, 15_000];

export async function proposeLinks(
  request: RippleRequest,
  summary: string,
  { signal, now = new Date() }: { signal?: AbortSignal; now?: Date } = {},
): Promise<ProposedMap> {
  const input = {
    event: request.event,
    summary,
    month: now.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
    business: request.businessType,
    city: request.city,
    purchases: request.purchases,
  };

  let system = SYSTEM;
  for (const timeoutMs of ATTEMPT_LIMITS_MS) {
    let problem = "it was not in the agreed format";
    try {
      const map = buildMap(await propose(system, input, timeoutMs, signal), request.event);
      if (map.nodes.some((node) => node.kind === "impact")) return map;
      problem =
        map.links.length === 0
          ? "no link went from the event, or from one level to the next one"
          : 'no box of kind "impact" could be reached from the event';
    } catch (error) {
      if (!(error instanceof AiError && error.code === "bad_reply")) throw error;
    }
    system = `${SYSTEM}\nYour last answer could not be used: ${problem}. Follow every rule this time.`;
  }
  throw new StopRun(
    "We couldn't map this event for your business. Try the saved example or reword the event.",
  );
}

/** A little more thinking than usual, because this step shapes the whole map. */
const propose = (system: string, input: object, timeoutMs: number, signal?: AbortSignal) =>
  generate({ system, input, schema: proposalShape, signal, thinking: "medium", timeoutMs });

interface Link {
  from: RippleNode;
  to: RippleNode;
  claim: string;
  query: string;
  secondQuery: string;
}

/** Repairs what is safe and drops the rest, so the map always obeys our rules. */
export function buildMap(proposal: Proposal, event: string): ProposedMap {
  const eventNode: RippleNode = {
    id: "n-event",
    kind: "event",
    label: shorten(event, MAX_LABEL),
    level: 0,
    direction: "unclear",
  };
  const boxes = readBoxes(proposal.nodes, eventNode);
  const links = limit(connected(readLinks(proposal.links, boxes), eventNode), eventNode);

  const used = new Set([eventNode, ...links.flatMap(({ from, to }) => [from, to])]);
  const uniqueId = idMaker();
  const queries = new Map<string, string>();
  const secondQueries = new Map<string, string>();
  const finished = links.map(({ from, to, claim, query, secondQuery }): RippleLink => {
    const id = uniqueId(`l-${from.id.slice(2)}-${to.id.slice(2)}`);
    const labels = `${from.label} ${to.label}`;
    const first = shorten(query, MAX_QUERY) || labels;
    // The same search again would only find the same pages.
    const second = [shorten(secondQuery, MAX_QUERY), labels].find((text) => text && plain(text) !== plain(first));
    queries.set(id, first);
    if (second) secondQueries.set(id, second);
    return {
      id,
      from: from.id,
      to: to.id,
      claim: cautious(claim, from, to),
      status: "checking",
      score: null,
      scoreParts: null,
      evidence: [],
    };
  });
  return { nodes: [...used].sort((a, b) => a.level - b.level), links: finished, queries, secondQueries };
}

/** Finds each box by the key the model used. Boxes with the same label become one. */
function readBoxes(nodes: Proposal["nodes"], eventNode: RippleNode): Map<string, RippleNode> {
  const byKey = new Map([["event", eventNode]]);
  const byLabel = new Map([[plain(eventNode.label), eventNode]]);
  const uniqueId = idMaker(["n-event"]);
  for (const { key, label: text, level, direction, kind: given } of nodes) {
    const name = key.trim();
    if (byKey.has(name) || !plain(text) || !isLevel(level)) continue;
    const kind = given === "impact" || /^your\s/i.test(text.trim()) ? "impact" : "effect";
    const label = shorten(kind === "impact" ? withYour(text.trim()) : text, MAX_LABEL);
    const node = byLabel.get(plain(label)) ?? {
      id: uniqueId(`n-${slug(name)}`),
      kind,
      label,
      level,
      direction,
    };
    byLabel.set(plain(label), node);
    byKey.set(name, node);
  }
  return byKey;
}

/**
 * Keeps links between known boxes that go exactly one level up, so loops can't survive. A
 * route ends at the user's own cost, so nothing may start there.
 */
function readLinks(links: Proposal["links"], boxes: Map<string, RippleNode>): Link[] {
  const seen = new Set<string>();
  return links.flatMap(({ from, to, claim, query, secondQuery }) => {
    const start = boxes.get(from.trim());
    const end = boxes.get(to.trim());
    if (!start || !end || end.level !== start.level + 1 || start.kind === "impact") return [];
    const pair = `${start.id} ${end.id}`;
    if (seen.has(pair)) return [];
    seen.add(pair);
    return [{ from: start, to: end, claim, query, secondQuery }];
  });
}

/** Drops links that can't be reached from the event, and sorts the rest by level. */
function connected(links: Link[], eventNode: RippleNode): Link[] {
  const reached = new Set([eventNode]);
  return links
    .toSorted((a, b) => a.from.level - b.from.level)
    .filter(({ from, to }) => reached.has(from) && reached.add(to));
}

/** With too many links, keeps whole paths to this user's own costs before anything else. */
function limit(links: Link[], eventNode: RippleNode): Link[] {
  if (links.length <= MAX_LINKS) return links;
  const kept = new Set<Link>();
  for (const { to: impact } of links.filter(({ to }) => to.kind === "impact")) {
    const path: Link[] = [];
    for (let box = impact; box !== eventNode; box = path[path.length - 1].from) {
      const into = links.filter(({ to }) => to === box);
      path.push(into.find((link) => kept.has(link)) ?? into[0]);
    }
    const extra = path.filter((link) => !kept.has(link));
    if (kept.size + extra.length <= MAX_LINKS) extra.forEach((link) => kept.add(link));
  }
  for (const link of links) if (kept.size < MAX_LINKS) kept.add(link);
  return connected(links.filter((link) => kept.has(link)), eventNode);
}

/** An unproven claim must sound unproven, so no certainty and no numbers. */
function cautious(claim: string, from: RippleNode, to: RippleNode): string {
  const text = claim.replace(/\s+/g, " ").trim();
  const tooSure = /\b(will|won['’]t|guarantee[sd]?|certainly|definitely)\b/i.test(text);
  const careful = /\b(may|might|could)\b/i.test(text);
  if (careful && !tooSure && !/\p{N}/u.test(text) && text.length <= MAX_CLAIM) return text;
  return `${from.label} may affect ${to.label}.`;
}

const isLevel = (level: number): level is 1 | 2 | 3 => level === 1 || level === 2 || level === 3;

const plain = (text: string) =>
  text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

const slug = (key: string) =>
  key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "box";

/** "Flour costs" becomes "Your flour costs", but "LPG costs" keeps its capitals. */
function withYour(label: string): string {
  if (/^your\s/i.test(label)) return `Your${label.slice(4)}`;
  return `Your ${/^\p{Lu}\p{Ll}/u.test(label) ? label[0].toLowerCase() + label.slice(1) : label}`;
}

function idMaker(taken: string[] = []): (id: string) => string {
  const used = new Set(taken);
  return (id) => {
    let name = id;
    for (let n = 2; used.has(name); n++) name = `${id}-${n}`;
    used.add(name);
    return name;
  };
}
