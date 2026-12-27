import { createHash } from "node:crypto";
import { z } from "zod";
import type { SearchResult } from "../you/search";
import type { Source } from "./types";

type Tier = Source["tier"];

const SITES: Record<Exclude<Tier, "other">, string[]> = {
  official: [
    "gov.in", "nic.in", "rbi.org.in", "gov", "gov.uk", "europa.eu", "un.org", "who.int",
    "imf.org", "worldbank.org", "wto.org", "imo.org", "bseindia.com", "nseindia.com",
  ],
  news: [
    "thehindu.com", "thehindubusinessline.com", "economictimes.indiatimes.com",
    "timesofindia.indiatimes.com", "livemint.com", "business-standard.com",
    "financialexpress.com", "indianexpress.com", "hindustantimes.com", "ndtv.com",
    "ndtvprofit.com", "moneycontrol.com", "aninews.in", "ptinews.com", "reuters.com",
    "apnews.com", "bloomberg.com", "bbc.com", "bbc.co.uk", "ft.com", "cnbc.com",
    "aljazeera.com", "theguardian.com", "businesstoday.in", "fortuneindia.com",
  ],
  trade: [
    "commodity-board.com", "globaloilsandfats.com", "hellenicshippingnews.com",
    "freightwaves.com", "lloydslist.com", "argusmedia.com", "spglobal.com",
    "bakeryandsnacks.com", "foodnavigator.com", "marinelog.com",
  ],
};

/** Shops and trade directories. A price list can never show why a price changed. */
const SHOPS = [
  "tradeindia.com", "indiamart.com", "exportersindia.com", "justdial.com", "volza.com",
  "alibaba.com", "accio.com", "made-in-china.com", "amazon.in", "amazon.com", "flipkart.com",
];

const PUBLISHERS: Record<string, string> = {
  "pib.gov.in": "Press Information Bureau",
  "rbi.org.in": "Reserve Bank of India",
  "thehindu.com": "The Hindu",
  "thehindubusinessline.com": "BusinessLine",
  "economictimes.indiatimes.com": "Economic Times",
  "timesofindia.indiatimes.com": "Times of India",
  "livemint.com": "Mint",
  "business-standard.com": "Business Standard",
  "financialexpress.com": "Financial Express",
  "indianexpress.com": "Indian Express",
  "hindustantimes.com": "Hindustan Times",
  "ndtv.com": "NDTV",
  "ndtvprofit.com": "NDTV Profit",
  "moneycontrol.com": "Moneycontrol",
  "aninews.in": "ANI",
  "ptinews.com": "PTI",
  "reuters.com": "Reuters",
  "apnews.com": "AP News",
  "bloomberg.com": "Bloomberg",
  "bbc.com": "BBC",
  "bbc.co.uk": "BBC",
  "ft.com": "Financial Times",
  "cnbc.com": "CNBC",
  "aljazeera.com": "Al Jazeera",
  "theguardian.com": "The Guardian",
  "businesstoday.in": "Business Today",
  "fortuneindia.com": "Fortune India",
  "commodity-board.com": "CMB News",
  "hellenicshippingnews.com": "Hellenic Shipping News",
  "freightwaves.com": "FreightWaves",
  "lloydslist.com": "Lloyd's List",
  "argusmedia.com": "Argus Media",
  "spglobal.com": "S&P Global",
  "bakeryandsnacks.com": "BakeryAndSnacks",
  "foodnavigator.com": "FoodNavigator",
  "marinelog.com": "Marine Log",
};

/** True for the site itself and its subdomains, but not for look-alike names. */
const belongsTo = (host: string, site: string) => host === site || host.endsWith(`.${site}`);

/** The site of a page, for comparing: no "www." and no capitals. */
export const hostOf = (url: string) =>
  new URL(url).hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");

export function tierOf(url: string): Tier {
  const host = hostOf(url);
  for (const tier of ["official", "news", "trade"] as const) {
    if (SITES[tier].some((site) => belongsTo(host, site))) return tier;
  }
  return "other";
}

export const isShop = (url: string): boolean => SHOPS.some((site) => belongsTo(hostOf(url), site));

export function publisherOf(url: string): string {
  const host = hostOf(url);
  const site = Object.keys(PUBLISHERS).find((name) => belongsTo(host, name));
  return site ? PUBLISHERS[site] : host;
}

/** The same page always gives the same address: no tracking parts, "#" part or last slash. */
export function plainAddress(url: string): string {
  const address = new URL(url);
  address.hash = "";
  for (const name of [...address.searchParams.keys()]) {
    if (name.toLowerCase().startsWith("utm_")) address.searchParams.delete(name);
  }
  return address.href.replace(/\/(?=\?|$)/, "");
}

/** The day a page gives, or null when it is missing, unreadable or in the future. */
export function dayOf(pageAge: string | null, now = new Date()): string | null {
  const day = pageAge?.trim().match(/^(\d{4}-\d{2}-\d{2})(?![\d-])/)?.[1];
  if (!day || !z.iso.date().safeParse(day).success) return null;
  // Day one of computer time means "no date" on many sites.
  if (day <= "1970-01-01") return null;
  // One day of room, because it is already tomorrow in some places.
  const latest = new Date(now.getTime() + 24 * 60 * 60 * 1_000).toISOString().slice(0, 10);
  return day <= latest ? day : null;
}

export function toSource(result: SearchResult, now = new Date()): Source {
  const id = `s-${createHash("sha256").update(plainAddress(result.url)).digest("hex").slice(0, 10)}`;
  const publisher = publisherOf(result.url);
  return {
    id,
    url: result.url,
    title: result.title.trim() || publisher,
    publisher,
    publishedAt: dayOf(result.pageAge, now),
    tier: tierOf(result.url),
    originId: id,
  };
}

/** Gives copies of one story the same originId. The first one seen sets it. */
export function markCopies(sources: Source[]): Source[] {
  const seen = new Map<string, string>();
  return sources.map((source) => {
    const title = plainTitle(source);
    const originId = seen.get(source.id) ?? (title && seen.get(title)) ?? source.originId;
    seen.set(source.id, originId);
    if (title && !seen.has(title)) seen.set(title, originId);
    return { ...source, originId };
  });
}

const plain = (text: string) =>
  text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** A title for comparing, or null when it is too short to identify one story. */
export function plainTitle({ title, publisher, url }: Source): string | null {
  const parts = title.split(/\s+[|–—-]\s+/);
  const names = [publisher, hostOf(url), hostOf(url).split(".")[0]].map((n) => plain(n).replaceAll(" ", ""));
  while (parts.length > 1) {
    const last = plain(parts[parts.length - 1]).replaceAll(" ", "");
    if (last && !names.some((name) => last === name || last === `the${name}`)) break;
    parts.pop();
  }
  const text = plain(parts.join(" "));
  return text.split(" ").length >= 4 ? text : null;
}
