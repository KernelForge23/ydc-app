import { z } from "zod";
import { extract } from "../you/extract";
import { YouError } from "../you/http";
import { financeResearch, type ResearchSource } from "../you/research";
import { search, type SearchResult } from "../you/search";
import { findAddress } from "./challenge";
import { chooseFullPage } from "./page-text";
import { cleanText, MAX_QUOTE, MIN_QUOTE, quoteIsOnPage } from "./quote-check";
import { plainAddress, toSource } from "./sources";
import { ADDRESS, PROMISE, shorten } from "./text";
import type { CompanyCard, RippleRequest, Source } from "./types";

const MOST_CARDS = 3;
/** More than we show, because some do not pass the checks. */
const MOST_COMPANIES = 4;
const MAX_EXPOSURE = 240;
const MAX_NAME = 80;
const TIME_LIMIT_MS = 90_000;
const MAX_QUERY = 380;

const companiesShape = z.object({
  companies: z.array(
    z.object({
      name: z.string(),
      stock_code: z.string().nullable().describe("NSE symbol or BSE code"),
      exposure: z.string(),
      quote: z.string(),
      quote_url: z.string(),
    }),
  ),
});
type Found = z.infer<typeof companiesShape>["companies"][number];

export interface FoundCompany {
  card: CompanyCard;
  sources: Source[];
}

export interface FindCompaniesOptions {
  signal?: AbortSignal;
  now?: Date;
  timeLimitMs?: number;
  /** Gets each company the moment it has passed every check. */
  onFound?: (company: FoundCompany) => void;
}

/** The cards double the price of a run, so RIPPLE_COMPANIES=off leaves them out. */
export const wantsCompanies = (): boolean =>
  process.env.RIPPLE_COMPANIES?.trim().toLowerCase() !== "off";

/**
 * Up to 3 listed companies that face the same costs. The sentence on a card is You.com's own
 * summary, not a quote. Behind it is a quote that we find word for word on a page that names
 * the company, and a search that shows its stock code. It may give fewer cards, or none.
 */
export async function findCompanies(
  request: RippleRequest,
  { signal, now = new Date(), timeLimitMs = TIME_LIMIT_MS, onFound }: FindCompaniesOptions = {},
): Promise<FoundCompany[]> {
  const limit = AbortSignal.timeout(timeLimitMs);
  const enough = new AbortController();
  const stop = AbortSignal.any([limit, enough.signal, ...(signal ? [signal] : [])]);
  const { content, sources } = await financeResearch(
    { input: writeTask(request, now), schema: companiesShape },
    { signal: stop },
  ).catch((error: unknown) => {
    throw limit.aborted && !signal?.aborted ? new YouError("finance_research", "timeout") : error;
  });

  const found: FoundCompany[] = [];
  await Promise.all(
    chooseCompanies(content.companies, sources).map(async (company) => {
      const proof = await findProof(company, stop);
      if (!proof || !(await isListed(company, stop)) || stop.aborted) return;
      const { name, exposure } = company;
      const source = toSource(proof, now);
      const card = { id: `c-${found.length + 1}`, name, exposure, sourceIds: [source.id] };
      found.push({ card, sources: [source] });
      onFound?.({ card, sources: [source] });
      // Three cards are enough, so the slower checks need not finish.
      if (found.length === MOST_CARDS) enough.abort();
    }),
  );
  if (signal?.aborted) throw signal.reason;
  return found;
}

/**
 * A page that names the company and holds the quote word for word. Search is asked first: it
 * knows the text of long PDF reports, which Extract took up to a minute to open in our tests.
 */
async function findProof(
  { name, stockCode, quote, page }: ChosenCompany,
  signal: AbortSignal,
): Promise<SearchResult | null> {
  const isAboutIt = (text: string) => namesCompany(text, name) || namesCode(text, stockCode);
  const query = `${name} ${quote}`.slice(0, MAX_QUERY);
  const results = await search({ query, count: 6, country: "IN" }, { signal }).catch(() => []);
  const holding = results.filter(
    ({ title, description, highlights }) =>
      highlights.some((passage) => quoteIsOnPage(quote, passage)) &&
      isAboutIt(cleanText([title, description, ...highlights].join(" "))),
  );
  const same = holding.find(({ url }) => plainAddress(url) === plainAddress(page.url));
  if (same ?? holding[0]) return same ?? holding[0];

  const opened = await extract(page.url, { signal }).catch(() => null);
  const text = chooseFullPage(opened, [], 0)?.passages[0] ?? "";
  if (!isAboutIt(text) || !quoteIsOnPage(quote, text)) return null;
  return { url: page.url, title: page.title || opened!.title, description: "", highlights: [], pageAge: null };
}

/**
 * News often says only "Britannia", and AWL's report still uses its old name. Both are
 * the stock code, which the listing search has tied to the full name.
 */
export const namesCode = (text: string, code: string): boolean =>
  /^[A-Z]{3,}$/.test(code) &&
  new RegExp(String.raw`(?<![\p{L}\d])(?:${code}|${code[0]}${code.slice(1).toLowerCase()})(?![\p{L}\d])`, "u").test(text);

/** Kept short on purpose: a longer task took Finance Research more than 90 seconds. */
function writeTask({ event, businessType, city, purchases }: RippleRequest, now: Date): string {
  const today = now.toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
  const buys = purchases.length > 0 ? ` that buys ${purchases.join(", ")}` : "";
  return `Today is ${today}. News event: ${event}.
Which companies listed in India, on the NSE or BSE, face the same higher costs from this event as
a small business (${businessType} in ${city})${buys}? Name ${MOST_COMPANIES}. For each one give:
- stock_code: its NSE symbol or BSE code
- exposure: one plain sentence, 200 characters at most, on what it buys or imports that this event
  affects. Facts only, with no amounts of money and no opinion on its shares.
- quote: one sentence that proves it, copied word for word from a source page
- quote_url: the address of that page. Prefer news articles and web pages from
  the last 12 months to PDF files.`;
}

/** True when a search result on the company shows its code right beside NSE or BSE. */
async function isListed({ name, stockCode }: ChosenCompany, signal: AbortSignal): Promise<boolean> {
  const results = await search({ query: `${name} share NSE BSE code`, count: 5, country: "IN" }, { signal }).catch(() => []);
  return results.some(({ title, description, highlights }) => {
    const text = cleanText([title, description, ...highlights].join(" "));
    return namesCompany(text, name) && showsCode(text, stockCode);
  });
}

export const showsCode = (text: string, code: string): boolean =>
  new RegExp(String.raw`\b(?:NSE|BSE)(?: code| symbol)?[\s:(-]{1,4}${code}(?![\w&])`, "i").test(text);

export interface ChosenCompany {
  name: string;
  exposure: string;
  quote: string;
  stockCode: string;
  page: ResearchSource;
}

/** Drops what breaks a rule before any page is paid for. */
export function chooseCompanies(found: Found[], sources: ResearchSource[]): ChosenCompany[] {
  const chosen: ChosenCompany[] = [];
  for (const { name: rawName, stock_code, exposure: raw, quote: rawQuote, quote_url } of found) {
    const name = cleanText(rawName);
    const exposure = fitSentences(cleanText(raw));
    const page = findAddress(quote_url, sources);
    const stockCode = readCode(stock_code);
    const quote = pickSentence(rawQuote, exposure);
    if (!name || name.length > MAX_NAME || !exposure || !stockCode || !page || !quote) continue;
    if ([ADVICE, PROMISE, ADDRESS, MONEY].some((rule) => rule.test(`${name} ${raw}`))) continue;
    if (!holdsNumbers(quote, exposure)) continue;
    if (chosen.some((other) => namesOf(other.name).some((one) => namesOf(name).includes(one)))) continue;
    chosen.push({ name, exposure, quote, stockCode, page });
    if (chosen.length === MOST_COMPANIES) break;
  }
  return chosen;
}

/** Research may copy a whole paragraph. The sentence closest to the card is the one to prove. */
function pickSentence(quote: string, exposure: string): string | null {
  const wanted = wordsOf(exposure);
  const shared = (text: string) => wordsOf(text).intersection(wanted).size;
  const sentences = cleanText(quote)
    .split(/(?<=[.!?])\s+(?=\p{Lu})/u)
    .filter(({ length }) => length >= MIN_QUOTE && length <= MAX_QUOTE);
  return sentences.toSorted((a, b) => shared(b) - shared(a))[0] ?? null;
}

/** The first letters of each longer word, so that "import" and "imports" match. */
const wordsOf = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) ?? []).map((word) => word.slice(0, 5)));

/** Only capitals, digits, "&" and "-". "NSE: BRITANNIA", "BRITANNIA" and "BSE 500825" all give the bare code. */
const readCode = (code: string | null): string | null =>
  code?.replace(/\b(?:NSE|BSE|code|symbol)\b/gi, " ").match(/[A-Z\d][A-Z\d&-]{1,14}/)?.[0] ?? null;

/**
 * Amounts are left out. In one test the amount was really in the report, but it was what was
 * left in the warehouse and not, as the sentence said, what the company had bought.
 */
const MONEY = /[₹$€£]|\b(?:rs|inr|usd|rupees?|dollars?|crores?|lakhs?)\b/i;

/** What is said about shares, not about goods: a company may buy oil and hold stock of it. */
const ADVICE = new RegExp(
  [
    String.raw`(?<!market )\bshares\b(?! of\b)|\bshare prices?\b|\bper share\b`,
    String.raw`\b(?:buy|sell|hold|own)(?:ing)? (?:\w+ )?shares\b`,
    String.raw`\b(?:strong|a|an?|rated?|rating|as) ["']?(?:buy|sell|hold|accumulate)\b`,
    String.raw`\b(?:buy|sell|hold|accumulate)["']? (?:rating|call|recommendation|the (?:stock|company))\b`,
    String.raw`\b(?:target price|price target|stock price|stock market|returns?|dividends?|upside|downside)\b`,
    String.raw`\b(?:out|under)perform|\b(?:over|under)(?:weight|valued)\b|\b(?:bullish|bearish|multibagger)\b`,
    String.raw`\binvestors?\b(?! (?:presentation|relations|page|report))|\banalysts?\b|\bvaluations?\b`,
  ].join("|"),
  "i",
);

/** As many whole sentences as fit, so that a cut never changes what a sentence says. */
function fitSentences(text: string): string {
  if (text.length <= MAX_EXPOSURE) return text;
  const end = [...text.slice(0, MAX_EXPOSURE + 1).matchAll(/[.!?](?=\s)/g)].at(-1)?.index;
  return end ? text.slice(0, end + 1) : shorten(text, MAX_EXPOSURE);
}

const plainWords = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]s\b/g, "")
    .replace(/['’.]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A company's names without "Ltd", and any older name given in brackets. */
function namesOf(name: string): string[] {
  const parts = [name.replace(/\([^)]*\)/g, " "), ...[...name.matchAll(/\(([^)]*)\)/g)].map(([, inside]) => inside)];
  return parts
    .map((part) =>
      plainWords(part)
        .replace(/^(?:the|formerly(?: known as)?|earlier|previously) /, "")
        .replace(/(?: (?:ltd|limited|pvt|private|plc|co|company|corporation|corp|inc))+$/, ""),
    )
    .filter((part) => part.length >= 3 && !/^(?:nse|bse|india)\b/.test(part));
}

export function namesCompany(page: string, name: string): boolean {
  const text = ` ${plainWords(page)} `;
  return namesOf(name).some((one) => text.includes(` ${one} `));
}

/** Every number in the sentence must be in its quote, as a percentage if it is one. */
export function holdsNumbers(quote: string, sentence: string): boolean {
  const inQuote = numbersOf(quote);
  return [...numbersOf(sentence)].every((number) => inQuote.has(number));
}

const numbersOf = (text: string) =>
  new Set(
    [...text.matchAll(/(\d+(?:,\d+)*(?:\.\d+)?)(\s*(?:%|per ?cent\b))?/gi)].map(
      ([, number, percent]) => `${Number(number.replaceAll(",", ""))}${percent ? "%" : ""}`,
    ),
  );
