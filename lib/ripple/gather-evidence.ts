import { z } from "zod";
import { generate } from "../ai/gemini";
import { extract, type ExtractedPage } from "../you/extract";
import { isOutOfCredit } from "../you/http";
import { limiter } from "../you/map-limit";
import { search, type SearchResult } from "../you/search";
import { choosePageText, type PageText } from "./page-text";
import type { ProposedMap } from "./propose-links";
import { cleanText, isNearCopy, quoteIsOnPage } from "./quote-check";
import { scoreLink } from "./score";
import { isShop, markCopies, plainTitle, toSource } from "./sources";
import type { Evidence, RippleLink, RippleStreamEvent, Source } from "./types";

const LINKS_AT_ONCE = 4;
/** The free Gemini tier allows 15 calls a minute, so one call checks a few links. */
const LINKS_PER_CALL = 3;
const PAGES_PER_LINK = 3;
const QUOTES_PER_LINK = 4;
const PAGE_LENGTH = 6_000;
/** A second search starts only this early, so that a slow run still has time for its actions. */
const SECOND_SEARCH_WITHIN_MS = 30_000;

/** For every prompt that picks quotes. */
export const COPYING_RULES = `- Copy each quote exactly, character for character, from one passage. Do not fix,
  shorten, join or translate it. Do not use "...".
- "[...]" marks a gap between passages. A quote never crosses it.
- A quote is one complete statement of 30 to 300 characters.
- Give the id of the claim and the id of the page the quote is from.`;

const SYSTEM = `You are a careful fact checker. You receive up to ${LINKS_PER_CALL} claims, each about one cause and
one effect, and passages from web pages.
For each claim, look through every page and pick the best quote from each page that has one
bearing directly on the claim, up to ${QUOTES_PER_LINK} quotes. Judge each claim on its own.
Rules:
${COPYING_RULES}
- stance "supports": the quote makes this cause and effect more believable, for the same
  product and place.
- stance "contradicts": the quote reports something that makes the claim less likely to be
  true now, such as the same cost falling, or a tax cut that offsets it.
- A different product, a different country, general uncertainty, or simply not mentioning
  the effect is NOT a contradiction. Leave it out.
- directness "states": the quote itself says one thing causes the other. Otherwise "implies".
- If nothing fits a claim, return nothing for it. An empty list is a good answer.`;

const quotesShape = z.object({
  quotes: z.array(
    z.object({
      claimId: z.string(),
      pageId: z.string(),
      quote: z.string(),
      stance: z.enum(["supports", "contradicts"]),
      directness: z.enum(["states", "implies"]),
    }),
  ),
});
type Suggested = z.infer<typeof quotesShape>["quotes"][number];

export interface QuoteCount {
  suggested: number;
  kept: number;
  /** Not on the page word for word, or a wrong length. */
  notOnPage: number;
  /** Named a claim or page that we did not send. */
  unknown: number;
  /** Shares no topic word with its claim. */
  offTopic: number;
  /** Repeats, and more quotes than we asked for. */
  extra: number;
}

export const noQuotes = (): QuoteCount => ({
  suggested: 0, kept: 0, notOnPage: 0, unknown: 0, offTopic: 0, extra: 0,
});

export interface EvidenceFound {
  links: RippleLink[];
  /** Only the sources that a kept quote names. */
  sources: Source[];
  /** How many links could not be checked, because a search or Gemini failed. */
  failedLinks: number;
  /** You.com refused a call because no credit is left. */
  isOutOfCredit: boolean;
  quotes: QuoteCount;
}

export interface GatherOptions {
  signal?: AbortSignal;
  /** When the run started. Scores count the age of a source from this day. */
  now?: Date;
  /** Gets each source, then the links that use it, as soon as they are ready. */
  send?: (event: RippleStreamEvent) => void;
}

export interface Page extends PageText {
  source: Source;
}

/**
 * Finds quotes for and against every link. Code, not the model, decides which ones count.
 * A link that the first search leaves without support gets a second one, in other words.
 */
export async function gatherEvidence(
  { links, queries, secondQueries }: Pick<ProposedMap, "links" | "queries"> & Partial<ProposedMap>,
  { signal, now = new Date(), send = () => {} }: GatherOptions = {},
): Promise<EvidenceFound> {
  const started = performance.now();
  const quotes = noQuotes();
  const failed = new Set<string>();
  const credit: Credit = { isOut: false };
  const used = sourceBook(send);
  const withScore = (link: RippleLink): RippleLink => ({
    ...link,
    ...scoreLink(link.evidence, used.all(), now.toISOString()),
  });
  const oneOfFew = limiter(LINKS_AT_ONCE);
  const readPage = pageReader(signal, credit);

  const searchFor = (query: string, known: Page[] = []) =>
    oneOfFew(async () => {
      try {
        if (!credit.isOut) return await findPages(query, readPage, signal, now, known);
      } catch (error) {
        if (signal?.aborted) throw error;
        if (isOutOfCredit(error)) credit.isOut = true;
      }
      return null;
    });
  const firstPages = links.map((link) => searchFor(queries.get(link.id) ?? link.claim));

  /** Gives a link its evidence and label, and sends it. */
  const finishLink = (link: RippleLink, evidence: Evidence[], pages: Map<string, Page>) => {
    for (const { sourceId, quote } of evidence) used.add(pages.get(sourceId)!.source, quote);
    const result = withScore({ ...link, evidence });
    send({ type: "link", link: result });
    return result;
  };

  async function checkGroup(group: RippleLink[], searched: Promise<Page[] | null>[]): Promise<RippleLink[]> {
    const own = await Promise.all(searched);
    const pages = joinPages(own.map((found) => found ?? []));
    let evidence: Evidence[][] = group.map(() => []);
    group.forEach(({ id }, index) => !own[index] && failed.add(id));
    let isAiWorking = true;
    if (pages.size > 0) {
      try {
        evidence = await findQuotes(group, queries, pages, quotes, signal);
      } catch (error) {
        if (signal?.aborted) throw error;
        isAiWorking = false;
        group.forEach(({ id }, index) => own[index]?.length && failed.add(id));
      }
    }
    if (signal?.aborted) throw signal.reason;

    const mayTryAgain = isAiWorking && performance.now() - started < SECOND_SEARCH_WITHIN_MS;
    const again = group.filter(
      ({ id }, index) => mayTryAgain && secondQueries?.has(id) && !evidence[index].some(isSupport),
    );
    // Nobody has to wait for the links that already have their proof.
    const done = new Map(
      group.flatMap((link, index) =>
        again.includes(link) ? [] : [[link.id, finishLink(link, evidence[index], pages)]],
      ),
    );
    if (again.length > 0) {
      const more = await searchAgain(again, again.map((link) => own[group.indexOf(link)]));
      if (signal?.aborted) throw signal.reason;
      const all = new Map([...more.pages, ...pages]);
      again.forEach((link, index) => {
        const both = [...evidence[group.indexOf(link)], ...more.evidence[index]];
        done.set(link.id, finishLink(link, both, all));
      });
    }
    return group.map(({ id }) => done.get(id)!);
  }

  /** Looks only at pages that the first search did not find. Without any, nothing changes. */
  async function searchAgain(group: RippleLink[], known: (Page[] | null)[]) {
    const own = await Promise.all(
      group.map((link, index) => searchFor(secondQueries!.get(link.id)!, known[index] ?? [])),
    );
    const pages = joinPages(own.map((found) => found ?? []));
    let evidence: Evidence[][] = group.map(() => []);
    try {
      if (pages.size > 0) evidence = await findQuotes(group, secondQueries!, pages, quotes, signal);
      // This search worked, so a first one that failed no longer matters.
      group.forEach(({ id }, index) => own[index] && failed.delete(id));
    } catch (error) {
      if (signal?.aborted) throw error;
    }
    return { evidence, pages };
  }

  const groups = Array.from({ length: Math.ceil(links.length / LINKS_PER_CALL) }, (_, index) =>
    index * LINKS_PER_CALL,
  );
  const finished = await Promise.all(
    groups.map((start) =>
      checkGroup(links.slice(start, start + LINKS_PER_CALL), firstPages.slice(start, start + LINKS_PER_CALL)),
    ),
  );

  // A later link can show that two sources are copies of one story, which lowers a score.
  const scored = finished.flat().map((link) => {
    const latest = withScore(link);
    if (latest.score !== link.score) send({ type: "link", link: latest });
    return latest;
  });

  return {
    links: scored,
    sources: used.all(),
    failedLinks: failed.size,
    isOutOfCredit: credit.isOut,
    quotes,
  };
}

const isSupport = ({ stance }: Evidence): boolean => stance === "supports";

/** Shared by the calls of one run, so that the first refusal stops the rest. */
interface Credit {
  isOut: boolean;
}

type ReadPage = (source: Source) => Promise<ExtractedPage | null>;

/** Fetches each page once in a run, however many links use it. */
function pageReader(signal: AbortSignal | undefined, credit: Credit): ReadPage {
  const pages = new Map<string, Promise<ExtractedPage | null>>();
  return ({ id, url }) => {
    const known = pages.get(id);
    if (known) return known;
    // Without the page, the highlights from Search may still be enough.
    const page = credit.isOut
      ? Promise.resolve(null)
      : extract(url, { signal }).catch((error: unknown) => {
          if (isOutOfCredit(error)) credit.isOut = true;
          return null;
        });
    pages.set(id, page);
    return page;
  };
}

async function findPages(
  query: string,
  readPage: ReadPage,
  signal: AbortSignal | undefined,
  now: Date,
  known: Page[],
): Promise<Page[]> {
  const results = await search({ query, count: 6, freshness: "year", country: "IN" }, { signal });
  const seen = new Set(known.map(({ source }) => source.id));
  const fresh = results.filter((result) => !isShop(result.url) && !seen.has(toSource(result, now).id));
  const pages = await Promise.all(
    choosePages(fresh, now).map(async ({ source, highlights }) => {
      const text = choosePageText(await readPage(source), highlights, PAGE_LENGTH);
      return text && { source, ...text };
    }),
  );
  if (signal?.aborted) throw signal.reason;
  return pages.filter((page) => page !== null);
}

const TIER_ORDER: Source["tier"][] = ["official", "news", "trade", "other"];

/**
 * Up to 3 pages from different publishers: better types of source first, then newest.
 * The closest match always stays, so a well-known site can't push it out.
 */
export function choosePages(
  results: SearchResult[],
  now: Date,
): { source: Source; highlights: string[] }[] {
  const all = results.map((result) => ({ source: toSource(result, now), highlights: result.highlights }));
  const sorted = all.toSorted(
    (a, b) =>
      TIER_ORDER.indexOf(a.source.tier) - TIER_ORDER.indexOf(b.source.tier) ||
      (b.source.publishedAt ?? "").localeCompare(a.source.publishedAt ?? ""),
  );
  const chosen: typeof all = [];
  const stories = new Set<string>();
  const origins = markCopies([all[0], ...sorted].filter(Boolean).map(({ source }) => source));
  [all[0], ...sorted].filter(Boolean).forEach((page, index) => {
    const names = [origins[index].originId, page.source.publisher];
    if (chosen.length === PAGES_PER_LINK || names.some((name) => stories.has(name))) return;
    names.forEach((name) => stories.add(name));
    chosen.push(page);
  });
  return chosen;
}

/** Puts the pages of a few links together. A page found twice keeps both excerpts. */
function joinPages(lists: Page[][]): Map<string, Page> {
  const pages = new Map<string, Page>();
  for (const page of lists.flat()) {
    const known = pages.get(page.source.id);
    if (!known) pages.set(page.source.id, page);
    else if (!known.excerpt.includes(page.excerpt)) {
      pages.set(page.source.id, {
        source: known.source,
        excerpt: `${known.excerpt} [...] ${page.excerpt}`,
        passages: [...new Set([...known.passages, ...page.passages])],
      });
    }
  }
  return pages;
}

export interface QuoteTask {
  system: string;
  /** The ids of the pages to check for each link, in the order of the links. Default: all. */
  pagesToCheck?: string[][];
}

/** Quotes for and against each link, in the order of the links. Each one passed the check. */
export async function findQuotes(
  links: RippleLink[],
  queries: Map<string, string>,
  pages: Map<string, Page>,
  counts: QuoteCount,
  signal: AbortSignal | undefined,
  task: QuoteTask = { system: SYSTEM },
): Promise<Evidence[][]> {
  const suggested = await pickQuotes(task, links, pages, signal);
  const topics = links.map(({ id, claim }) => topicWords(`${claim} ${queries.get(id) ?? ""}`));
  return checkQuotes(suggested, links, topics, pages, counts);
}

async function pickQuotes(
  { system, pagesToCheck }: QuoteTask,
  links: RippleLink[],
  pages: Map<string, Page>,
  signal: AbortSignal | undefined,
): Promise<Suggested[]> {
  // Short ids, because a model can miscopy a long one.
  const ids = [...pages.keys()];
  const { quotes } = await generate({
    system,
    input: {
      claims: links.map(({ claim }, index) => ({
        id: `claim${index + 1}`,
        claim,
        pages: pagesToCheck?.[index].map((id) => `page${ids.indexOf(id) + 1}`),
      })),
      pages: [...pages.values()].map(({ source, excerpt }, index) => ({
        id: `page${index + 1}`,
        publisher: source.publisher,
        date: source.publishedAt,
        title: source.title,
        text: excerpt,
      })),
    },
    schema: quotesShape,
    signal,
    timeoutMs: 30_000,
    // A busy model needs a moment, and a failed call would cost several links their proof.
    retryWaitMs: 3_000,
  });
  const realId = (id: string, kind: string, known: string[]) =>
    known[Number(id.trim().match(new RegExp(`^${kind}([1-9]\\d?)$`))?.[1]) - 1] ?? "";
  return quotes.map((quote) => ({
    ...quote,
    claimId: realId(quote.claimId, "claim", links.map(({ id }) => id)),
    pageId: realId(quote.pageId, "page", ids),
  }));
}

/** The promise of Ripple: a quote counts only if code finds it on the page it names. */
function checkQuotes(
  suggested: Suggested[],
  links: RippleLink[],
  topics: Set<string>[],
  pages: Map<string, Page>,
  counts: QuoteCount,
): Evidence[][] {
  const evidence = links.map((): Evidence[] => []);
  for (const { claimId, pageId, quote, stance, directness } of suggested) {
    counts.suggested++;
    const index = links.findIndex(({ id }) => id === claimId);
    const kept = evidence[index];
    const page = pages.get(pageId);
    const text = cleanText(quote);
    if (!kept || !page) counts.unknown++;
    else if (!page.passages.some((passage) => quoteIsOnPage(text, passage))) counts.notOnPage++;
    else if (![...topicWords(text)].some((word) => topics[index].has(word))) counts.offTopic++;
    else if (
      kept.length === QUOTES_PER_LINK ||
      kept.some((item) => item.sourceId === pageId && (item.quote.includes(text) || text.includes(item.quote)))
    ) counts.extra++;
    else {
      counts.kept++;
      kept.push({ sourceId: pageId, quote: text, stance, directness });
    }
  }
  return evidence;
}

const COMMON = new Set(
  "and are but could for from has have higher into its may might more not over said that the their this was were which will with your".split(" "),
);

/** The first letters of each telling word, so that "imports" and "imported" match. */
const topicWords = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? [])
      .filter((word) => !COMMON.has(word))
      .map((word) => word.slice(0, 5)),
  );

/**
 * Keeps the sources in use. Sources share an originId, and so count once, when they have
 * the same publisher, the same title or nearly the same quote.
 */
function sourceBook(send: (event: RippleStreamEvent) => void) {
  const sources = new Map<string, Source>();
  const originOf = new Map<string, string>();
  const quotes = new Set<string>();

  return {
    all: () => [...sources.values()],
    add(source: Source, quote: string) {
      const title = plainTitle(source);
      quotes.add(quote);
      const copies = [...quotes].filter((other) => other === quote || isNearCopy(other, quote));
      const names = [
        `publisher ${source.publisher}`,
        ...copies.map((copy) => `quote ${copy}`),
        ...(title ? [`title ${title}`] : []),
      ];
      const known = [...new Set(names.flatMap((name) => originOf.get(name) ?? []))];
      const originId = known[0] ?? source.originId;
      for (const [name, origin] of originOf) if (known.includes(origin)) originOf.set(name, originId);
      for (const name of names) originOf.set(name, originId);

      const changed = [...sources.values()].filter((item) => known.slice(1).includes(item.originId));
      if (!sources.has(source.id)) changed.push(source);
      for (const item of changed) {
        const updated = { ...item, originId };
        sources.set(item.id, updated);
        send({ type: "source", source: updated });
      }
    },
  };
}
