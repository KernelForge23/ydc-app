import { answer, MAX_ANSWER_QUERY } from "../you/answer";
import { YouError, type CallOptions } from "../you/http";
import { cleanText } from "./quote-check";
import { plainAddress, publisherOf } from "./sources";
import { INVESTING, shorten } from "./text";
import type { AskAnswer, AskRequest, AskSource } from "./types";

const MOST_SOURCES = 5;
const MAX_EXCERPT = 300;
const MAX_CITY = 60;

/**
 * Answers one question about one link, without memory of earlier ones. The words are
 * You.com's own and Ripple does not check them, so they never change a label or a score.
 */
export async function askAboutLink(request: AskRequest, options: CallOptions = {}): Promise<AskAnswer> {
  const reply = await answer(
    // Without a limit on age, an early test described an old duty rise and missed the later cut.
    { query: writeQuery(request), freshness: "year", country: "IN" },
    options,
  );
  const text = plainText(reply.text);
  if (!text) throw new YouError("answer", "bad_reply");

  const titles = new Map(reply.results.map(({ url, title }) => [plainAddress(url), title.trim()]));
  const sources = new Map<string, AskSource>();
  // Only what the answer cites. Other pages that were found prove nothing about it.
  for (const { url, excerpts } of reply.citations) {
    const address = plainAddress(url);
    if (sources.has(address) || sources.size === MOST_SOURCES) continue;
    const excerpt = shorten(tidyStart(cleanText(excerpts[0] ?? "")), MAX_EXCERPT);
    sources.set(address, { url, title: titles.get(address) || publisherOf(url), excerpt: excerpt || null });
  }
  return { text, sources: [...sources.values()] };
}

/** The whole question, and as much of the claim as fits into what the Answer API accepts. */
export function writeQuery({ question, claim, city }: AskRequest): string {
  const place = `. City: ${shorten(city, MAX_CITY)})`;
  const start = `${question} (About: `;
  const room = MAX_ANSWER_QUERY - start.length - place.length;
  return start + shorten(claim.trim().replace(/\.+$/, ""), room) + place;
}

/** Whether to buy a company is not for Ripple to say. Buying more flour is fine. */
export const asksForShareAdvice = (question: string): boolean =>
  INVESTING.test(question) ||
  /शेयर/.test(question) ||
  /\bstocks? (?:price|tip|pick|market)|\b(?:which|what|best) stocks\b/i.test(question) ||
  /\b(?:[Bb]uy|[Ss]ell|[Hh]old)(?:ing)? (?:the )?\p{Lu}[\p{L}&]*(?: \p{Lu}[\p{L}&]*)* stocks?\b/u.test(question);

/** You.com can cut an excerpt in the middle of a sentence, or even of a word. */
function tidyStart(excerpt: string): string {
  const whole = excerpt.replace(/^(?:\p{M}\S*|[b-z](?= ))\s*/u, "");
  return whole !== excerpt || /^\p{Ll}/u.test(whole) ? `…${whole}` : whole;
}

/** Keeps the lines, but no Markdown marks and no citation numbers. */
function plainText(markdown: string): string {
  return markdown
    .replace(/\[\[?\d+(?:, ?\d+)*\]?\](?:\([^)]*\))?/g, "")
    .split("\n")
    .map((line) => cleanText(line.replace(/^\s*[-*+]\s+/, "• ")).replace(/ +([.,;:!?])/g, "$1"))
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
    .join("\n");
}
