import { z } from "zod";
import { extract } from "../you/extract";
import { YouError } from "../you/http";
import { research, type ResearchSource } from "../you/research";
import { COPYING_RULES, findQuotes, noQuotes, type Page, type QuoteCount } from "./gather-evidence";
import { chooseFullPage } from "./page-text";
import type { ProposedMap } from "./propose-links";
import { cleanText } from "./quote-check";
import { scoreLink } from "./score";
import { hostOf, plainAddress, toSource } from "./sources";
import type { Evidence, RippleLink, RippleRequest, Source } from "./types";

/** With 3, Gemini overlooked good quotes in our tests. */
const LINKS_PER_CALL = 2;
const FINDINGS_PER_LINK = 2;
const PAGE_LENGTH = 6_000;

const findingsShape = z.object({
  findings: z.array(
    z.object({
      claim_id: z.string(),
      opposes: z.boolean(),
      what_changed: z.string(),
      source_url: z.string().nullable(),
      source_date: z.string().nullable().describe("YYYY-MM-DD"),
    }),
  ),
});
type Finding = z.infer<typeof findingsShape>["findings"][number];

const TASK = `For each claim, find the strongest evidence from the last 12 months that weakens or
contradicts it: policy changes, tax or duty cuts, falling prices, or alternative supply.
For a claim about what the business pays for a product, always check whether the country has
changed a tax, import duty or price rule on that same product.
Prefer official notices. Give up to two findings for each claim. Give one source page for
each finding, with its address copied exactly from your sources, and the date of that page.
If you find nothing specific to that claim, set opposes to false.`;

const SCEPTIC = `You are a fair sceptic. You receive up to ${LINKS_PER_CALL} claims, each about one cause and one
effect, and passages from web pages that may weaken them.
Each claim lists the pages to check for it. Check every one of those pages, and pick from each
the one quote that best shows the effect is now smaller, offset or no longer happening.
Judge each claim on its own: one page, and even one quote, can weaken several claims.
What counts:
- the same cost or price clearly falling, over a month or more
- a tax or duty cut on the same product, even if the quote does not mention the cause
- new supply, or the disruption itself easing
What does not count: a different product, another country's market or another shipping route,
a price that stays the same, a small dip or a change over days or a few weeks, a price that
is still far above its level before the event, a forecast without any fact, general uncertainty, or a quote
that supports the claim. Leave these out.
Rules:
${COPYING_RULES}
- Prefer a quote that names the product and says what changed.
- stance is "contradicts". directness "states": the quote itself says the cost or effect is
  lower. Otherwise "implies".
- If a page has nothing that fits a claim, return nothing for that pair.`;

export interface Challenge {
  /** For each link id, quotes against it. Each one is on its page word for word. */
  opposing: Map<string, Evidence[]>;
  sources: Source[];
  /** For checks and the log. */
  quotes: QuoteCount;
}

export interface ChallengeOptions {
  signal?: AbortSignal;
  now?: Date;
}

/**
 * The sceptic: one Research call looks for facts against every link. Its own words are
 * never used. We open each page it names, and quotes pass the same check as all others.
 */
export async function challengeLinks(
  { links, queries }: Pick<ProposedMap, "links" | "queries">,
  request: RippleRequest,
  { signal, now = new Date() }: ChallengeOptions = {},
): Promise<Challenge> {
  const { content, sources } = await research(
    { input: writeTask(links, request, now), schema: findingsShape },
    { signal },
  );
  const wanted = choosePages(content.findings, sources, links);
  const pages = await readPages(wanted, signal, now);
  if (signal?.aborted) throw signal.reason;

  const quotes = noQuotes();
  const opposing = new Map<string, Evidence[]>();
  const challenged = links.filter(({ id }) => pagesFor(id, wanted, pages).size > 0);
  const groups = Array.from({ length: Math.ceil(challenged.length / LINKS_PER_CALL) }, (_, index) =>
    challenged.slice(index * LINKS_PER_CALL, (index + 1) * LINKS_PER_CALL),
  );
  await Promise.all(
    groups.map(async (group) => {
      const own = group.map(({ id }) => pagesFor(id, wanted, pages));
      const together = new Map(own.flatMap((found) => [...found]));
      const evidence = await findQuotes(group, queries, together, quotes, signal, {
        system: SCEPTIC,
        pagesToCheck: own.map((found) => [...found.keys()]),
      });
      group.forEach(({ id }, index) => {
        // Only a page that Research named for this very link may speak against it.
        const against = evidence[index].filter(
          ({ stance, sourceId }) => stance === "contradicts" && own[index].has(sourceId),
        );
        if (against.length > 0) opposing.set(id, against);
      });
    }),
  );

  const used = new Set([...opposing.values()].flat().map(({ sourceId }) => sourceId));
  const kept = [...pages.values()].map(({ source }) => source).filter(({ id }) => used.has(id));
  return { opposing, sources: kept, quotes };
}

function writeTask(links: RippleLink[], { event, businessType, city }: RippleRequest, now: Date): string {
  const today = now.toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
  // Short ids, because a model can miscopy a long one.
  const claims = links.map(({ claim }, index) => `claim${index + 1}: ${claim}`);
  return [
    TASK,
    `Today is ${today}. The claims are about this business: ${businessType} in ${city}.`,
    `The news event: ${event}`,
    "Claims:",
    ...claims,
  ].join("\n");
}

interface WantedPage {
  linkId: string;
  page: ResearchSource;
  date: string | null;
}

/** Turns findings into pages to open. A finding without a page we can trust is dropped. */
export function choosePages(
  findings: Finding[],
  sources: ResearchSource[],
  links: RippleLink[],
): WantedPage[] {
  const wanted: WantedPage[] = [];
  for (const { claim_id, opposes, source_url, source_date } of findings) {
    const link = links[Number(claim_id.trim().match(/^claim([1-9]\d?)$/)?.[1]) - 1];
    const page = source_url && findAddress(source_url, sources);
    if (!opposes || !link || !page) continue;
    const others = wanted.filter(({ linkId }) => linkId === link.id);
    if (others.length === FINDINGS_PER_LINK || others.some((other) => other.page === page)) continue;
    wanted.push({ linkId: link.id, page, date: source_date });
  }
  return wanted;
}

/**
 * Research can misspell an address, so only one from its own list of sources counts:
 * the same address, or else the only one from the same site.
 */
export function findAddress(address: string, sources: ResearchSource[]): ResearchSource | null {
  if (!URL.canParse(address)) return null;
  const same = sources.find(({ url }) => plainAddress(url) === plainAddress(address));
  if (same) return same;
  const sameSite = new Map(
    sources
      .filter(({ url }) => hostOf(url) === hostOf(address))
      .map((source) => [plainAddress(source.url), source]),
  );
  return sameSite.size === 1 ? [...sameSite.values()][0] : null;
}

/** Opens each page once. A page that can't be read is left out, but one must be readable. */
async function readPages(
  wanted: WantedPage[],
  signal: AbortSignal | undefined,
  now: Date,
): Promise<Map<string, Page>> {
  let failure = new YouError("extract", "bad_reply");
  const byAddress = Map.groupBy(wanted, ({ page }) => plainAddress(page.url));
  const read = await Promise.all(
    [...byAddress.values()].map(async (items): Promise<Page | null> => {
      const { url, title, snippets } = items[0].page;
      const page = await extract(url, { signal }).catch((error: unknown) => {
        if (error instanceof YouError) failure = error;
        return null;
      });
      const text = chooseFullPage(page, snippets, PAGE_LENGTH);
      if (!text) return null;
      const date = items.map((item) => item.date).find((day) => day && pageShowsDate(text.passages[0], day));
      const found = { url, title: title || page!.title, description: "", highlights: [], pageAge: date ?? null };
      return { source: toSource(found, now), ...text };
    }),
  );
  const pages = read.filter((page) => page !== null);
  // Opening nothing is not the same as finding nothing, and the user must be told.
  if (wanted.length > 0 && pages.length === 0) throw failure;
  return new Map(pages.map((page) => [page.source.id, page]));
}

const pagesFor = (linkId: string, wanted: WantedPage[], pages: Map<string, Page>) => {
  const addresses = new Set(
    wanted.filter((item) => item.linkId === linkId).map(({ page }) => plainAddress(page.url)),
  );
  return new Map([...pages].filter(([, { source }]) => addresses.has(plainAddress(source.url))));
};

const MONTHS = [
  "jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?",
  "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?",
];

/** Research can invent a date, so it counts only if the page itself shows that day. */
export function pageShowsDate(text: string, day: string): boolean {
  const [, year, month, date] = day.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
  const name = MONTHS[Number(month) - 1];
  if (!name) return false;
  const d = `0?${Number(date)}`;
  const ways = [
    `${d}(?:st|nd|rd|th)?[ -]${name}\\.?,?[ -]${year}`,
    `${name}\\.? ${d}(?:st|nd|rd|th)?,? ${year}`,
    `${year}-${month}-${date}`,
    `${d}(?<mark>[/.-])0?${Number(month)}\\k<mark>${year}`,
  ];
  return ways.some((way) => new RegExp(`(?<![\\p{L}\\d])${way}(?!\\d)`, "iu").test(cleanText(text)));
}

/**
 * Adds the opposing quotes to links that already have their own result, and scores them
 * again. Gives only the sources and links that changed.
 */
export function addOpposing(
  { opposing, sources }: Pick<Challenge, "opposing" | "sources">,
  links: RippleLink[],
  known: Source[],
  now: Date,
): { links: RippleLink[]; sources: Source[] } {
  const all = new Map(known.map((source) => [source.id, source]));
  const changedSources: Source[] = [];
  for (const source of sources) {
    const old = all.get(source.id);
    // Search is the better judge of a date, so its date stays.
    if (old && (old.publishedAt || !source.publishedAt)) continue;
    const latest = old ? { ...old, publishedAt: source.publishedAt } : source;
    all.set(source.id, latest);
    changedSources.push(latest);
  }

  const changedLinks = links.flatMap((link) => {
    const fresh = (opposing.get(link.id) ?? []).filter(
      (item) => !link.evidence.some(
        ({ sourceId, quote }) =>
          sourceId === item.sourceId && (quote.includes(item.quote) || item.quote.includes(quote)),
      ),
    );
    const evidence = [...link.evidence, ...fresh];
    const result = scoreLink(evidence, [...all.values()], now.toISOString());
    const isSame = fresh.length === 0 && result.status === link.status && result.score === link.score;
    return isSame ? [] : [{ ...link, evidence, ...result }];
  });
  return { links: changedLinks, sources: changedSources };
}
