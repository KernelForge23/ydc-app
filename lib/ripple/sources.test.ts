import { expect, it } from "vitest";
import type { SearchResult } from "../you/search";
import { dayOf, isShop, markCopies, publisherOf, tierOf, toSource } from "./sources";

const now = new Date("2026-12-26T20:00:00Z");
const page = (url: string, title = "", pageAge: string | null = null): SearchResult => ({
  url, title, pageAge, description: "", highlights: [],
});
const origins = (...pages: SearchResult[]) =>
  markCopies(pages.map((p) => toSource(p, now))).map((source) => source.originId);

it.each([
  ["2026-12-19T08:50:03", "2026-12-19"],
  ["2026-12-19", "2026-12-19"],
  ["2026-12-27T01:30:00+05:30", "2026-12-27"],
  ["2026-12-28", null],
  ["2027-12-19T00:00:00", null],
  ["2026-02-30T00:00:00", null],
  ["1970-01-01T00:00:00", null],
  ["yesterday", null],
  ["19/12/2026", null],
  ["2026-12-190", null],
  ["", null],
  [null, null],
])("reads the date %j as %j", (given, expected) => {
  expect(dayOf(given, now)).toBe(expected);
});

it.each([
  ["https://pib.gov.in/x", "official", "Press Information Bureau"],
  ["https://www.pib.gov.in/x", "official", "Press Information Bureau"],
  ["https://PIB.GOV.IN./x", "official", "Press Information Bureau"],
  ["https://pib.gov.in.example.com/x", "other", "pib.gov.in.example.com"],
  ["https://notpib-gov.in/x", "other", "notpib-gov.in"],
  ["https://fakereuters.com/x", "other", "fakereuters.com"],
  ["https://agriculture.economictimes.indiatimes.com/x", "news", "Economic Times"],
  ["https://www.ndtvprofit.com/x", "news", "NDTV Profit"],
  ["https://www.eia.gov/x", "official", "eia.gov"],
  ["https://www.freightwaves.com/x", "trade", "FreightWaves"],
  ["https://www.businesstoday.in/x", "news", "Business Today"],
  ["https://www.fortuneindia.com/x", "news", "Fortune India"],
  ["https://www.marinelog.com/x", "trade", "Marine Log"],
  ["https://blog.example.org/x", "other", "blog.example.org"],
])("sorts %s as %s from %s", (url, tier, publisher) => {
  expect(tierOf(url)).toBe(tier);
  expect(publisherOf(url)).toBe(publisher);
});

it("gives the same page the same id, whatever its tracking parts", () => {
  const ids = ["https://a.in/x", "https://a.in/x/", "https://a.in/x?utm_source=t&utm_medium=m", "https://a.in/x/?UTM_id=1#top"]
    .map((url) => toSource(page(url), now).id);
  expect(new Set(ids).size).toBe(1);
  expect(ids[0]).toMatch(/^s-[0-9a-f]{10}$/);
  expect(toSource(page("https://a.in/x?id=2"), now).id).not.toBe(ids[0]);
});

it("finds copies of a story by address or title", () => {
  const title = "Oil prices climb as Hormuz traffic slows";
  const [first, ...copies] = origins(
    page("https://www.reuters.com/1", `${title} | Reuters`),
    page("https://www.reuters.com/1?utm_source=x", "Another title for the same page"),
    page("https://b.in/2", `${title.toUpperCase()}!`),
    page("https://www.thehindu.com/3", `${title} - The Hindu`),
  );
  expect(copies).toEqual([first, first, first]);
});

it("keeps different stories apart", () => {
  const separate = origins(
    page("https://a.in/1", "Oil prices climb as Hormuz traffic slows"),
    page("https://b.in/1", "Oil prices climb as Hormuz traffic slows - what bakers should do"),
    page("https://c.in/1", "Latest news"),
    page("https://d.in/1", "Latest news"),
    page("https://e.in/1", ""),
    page("https://f.in/1", ""),
  );
  expect(new Set(separate).size).toBe(6);
  const hindi = origins(
    page("https://a.in/2", "होर्मुज़ में जहाज़ों की आवाजाही घटी"),
    page("https://b.in/2", "होर्मुज़ में जहाज़ों की आवाजाही बढ़ी"),
  );
  expect(new Set(hindi).size).toBe(2);
});

it("uses the publisher when a page has no title", () => {
  expect(toSource(page("https://www.reuters.com/1", "  "), now).title).toBe("Reuters");
});

it.each([
  ["https://www.tradeindia.com/manufacturers/foam.html", true],
  ["https://plantin.alibaba.com/snacks", true],
  ["https://nottradeindia.com/news", false],
  ["https://www.thehindubusinessline.com/tradeindia.com", false],
])("knows whether %s is a shop", (url, expected) => {
  expect(isShop(url)).toBe(expected);
});
