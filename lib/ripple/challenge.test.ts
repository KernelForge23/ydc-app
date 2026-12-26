import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, generate } from "../ai/gemini";
import { extract } from "../you/extract";
import { YouError } from "../you/http";
import { research } from "../you/research";
import { addOpposing, challengeLinks, choosePages, findAddress, pageShowsDate } from "./challenge";
import { scoreLink } from "./score";
import type { Evidence, RippleLink, Source } from "./types";

vi.mock("../you/research", () => ({ research: vi.fn() }));
vi.mock("../you/extract", () => ({ extract: vi.fn() }));
vi.mock("../ai/gemini", async (original) => ({
  ...(await original<typeof import("../ai/gemini")>()), generate: vi.fn(),
}));
const researchMock = vi.mocked(research);
const extractMock = vi.mocked(extract);
const aiMock = vi.mocked(generate);

const now = new Date("2026-12-26T12:00:00Z");
const request = { event: "Strait of Hormuz disruption", businessType: "Bakery", city: "Pune", purchases: ["Edible oil"] };
const makeLinks = (count: number): RippleLink[] => Array.from({ length: count }, (_, i) => ({
  id: `l-${i}`, from: "n-event", to: `n-${i}`, claim: `Freight may raise edible oil import costs on route ${i}.`,
  status: "checking", score: null, scoreParts: null, evidence: [],
}));
const DUTY = "The Government has reduced the import duty on crude edible oils to zero.";
const filler = "This is another sentence of the notice. ".repeat(30);
const page = (url: string, title = "Duty notice") => ({ url, title, snippets: [] as string[] });
const PIB = "https://www.pib.gov.in/notice?id=1";
const finding = (n: number, url: string | null = PIB, extra = {}) => ({
  claim_id: `claim${n}`, opposes: true, what_changed: "RESEARCH WORDS", source_url: url, source_date: "2026-09-24" as string | null, ...extra,
});
const finds = (findings: ReturnType<typeof finding>[], sources = [page(PIB)]) =>
  researchMock.mockResolvedValue({ content: { findings }, sources } as never);
type Input = { claims: { id: string }[]; pages: { id: string; text: string }[] };
/** Quotes the duty cut against every claim from every page. */
const eager = (text = DUTY, stance = "contradicts") => aiMock.mockImplementation(async ({ input }) => {
  const { claims, pages } = input as Input;
  return { quotes: claims.flatMap(({ id }) => pages.map((item) => ({ claimId: id, pageId: item.id, quote: text, stance, directness: "implies" }))) } as never;
});
const run = (count = 1, options = {}) => {
  const links = makeLinks(count);
  return challengeLinks({ links, queries: new Map() }, request, { now, ...options });
};

beforeEach(() => {
  researchMock.mockReset();
  extractMock.mockReset().mockImplementation(async (url) => ({ url, title: "", text: `24 SEP 2026. ${filler} ${DUTY}` }));
  aiMock.mockReset();
  finds([finding(1)]);
  eager();
});

describe("finding opposing quotes", () => {
  it("keeps a quote that is on the page, with its source and date", async () => {
    const { opposing, sources } = await run();
    expect(opposing).toEqual(new Map([["l-0", [{ sourceId: sources[0].id, quote: DUTY, stance: "contradicts", directness: "implies" }]]]));
    expect(sources).toMatchObject([{ url: PIB, tier: "official", publisher: "Press Information Bureau", publishedAt: "2026-09-24" }]);
    expect(JSON.stringify([...opposing])).not.toContain("RESEARCH WORDS");
  });

  it("makes one Research call for all links, with short ids and the date", async () => {
    await run(12);
    expect(researchMock).toHaveBeenCalledTimes(1);
    const { input } = researchMock.mock.calls[0][0];
    expect(input).toContain("claim12: Freight may raise edible oil import costs on route 11.");
    expect(input).toContain("Today is 26 December 2026.");
    expect(input).not.toContain("l-0");
  });

  it.each([
    ["a quote that is not on the page", () => eager("The Government has reduced the import duty on crude edible oils to five.")],
    ["a quote that supports the claim", () => eager(DUTY, "supports")],
    ["no findings", () => finds([])],
    ["a finding that does not oppose", () => finds([finding(1, PIB, { opposes: false })])],
  ])("changes nothing for %s", async (_name, setUp) => {
    setUp();
    expect(await run()).toMatchObject({ opposing: new Map(), sources: [] });
  });

  it.each([
    ["can't be opened", () => extractMock.mockRejectedValue(new YouError("extract", "http_error", 402)), 402],
    ["is an error page", () => extractMock.mockImplementation(async (url) => ({ url, title: "404", text: `${filler} ${DUTY}` })), null],
    ["is empty", () => extractMock.mockImplementation(async (url) => ({ url, title: "", text: "" })), null],
  ])("fails, instead of finding nothing, when the only page %s", async (_name, setUp, status) => {
    setUp();
    await expect(run()).rejects.toMatchObject({ name: "YouError", status });
    expect(aiMock).not.toHaveBeenCalled();
  });

  it("goes on when at least one page can be opened", async () => {
    const other = page("https://other.in/a");
    finds([finding(1), finding(2, other.url)], [page(PIB), other]);
    extractMock.mockImplementation(async (url) => {
      if (url === other.url) throw new YouError("extract", "timeout");
      return { url, title: "", text: `${filler} ${DUTY}` };
    });
    expect([...(await run(2)).opposing.keys()]).toEqual(["l-0"]);
  });

  it("does not trust Research's own excerpt as the words of the page", async () => {
    finds([finding(1)], [{ ...page(PIB), snippets: [DUTY] }]);
    extractMock.mockImplementation(async (url) => ({ url, title: "", text: filler }));
    expect((await run()).opposing.size).toBe(0);
  });

  it("lets a page speak only against the link it was found for, and opens it once", async () => {
    const other = page("https://other.in/a");
    finds([finding(1), finding(2, other.url), finding(3)], [page(PIB), other]);
    const { opposing, sources } = await run(3);
    const site = (id: string) => opposing.get(id)!.map(({ sourceId }) => sources.find((item) => item.id === sourceId)!.url);
    expect([site("l-0"), site("l-1"), site("l-2")]).toEqual([[PIB], [other.url], [PIB]]);
    expect(extractMock).toHaveBeenCalledTimes(2);
  });

  it("tells Gemini which pages to check for each claim, two claims at a time", async () => {
    const other = page("https://other.in/a");
    finds([finding(1), finding(2, other.url), finding(2), finding(3)], [page(PIB), other]);
    await run(3);
    const claims = aiMock.mock.calls.map(([{ input }]) => (input as { claims: { id: string; pages: string[] }[] }).claims.map(({ id, pages }) => [id, pages]));
    expect(claims).toEqual([[["claim1", ["page1"]], ["claim2", ["page1", "page2"]]], [["claim1", ["page1"]]]]);
  });

  it("drops a date that the page does not show", async () => {
    finds([finding(1, PIB, { source_date: "2026-09-25" })]);
    expect((await run()).sources[0].publishedAt).toBeNull();
  });

  it("passes on a failure of Research or Gemini, and stops when told to", async () => {
    aiMock.mockRejectedValue(new AiError("timeout"));
    await expect(run()).rejects.toThrow(AiError);
    researchMock.mockRejectedValue(new YouError("research", "timeout"));
    await expect(run()).rejects.toThrow(YouError);
    finds([finding(1)]);
    aiMock.mockClear();
    await expect(run(1, { signal: AbortSignal.abort() })).rejects.toBeDefined();
    expect(aiMock).not.toHaveBeenCalled();
  });
});

describe("addresses", () => {
  const sources = [page("https://www.pib.gov.in/notice?id=1&utm_source=x"), page("https://a.in/1"), page("https://a.in/2"), page("https://news.b.in/x")];
  it.each([
    ["the same address", "https://www.pib.gov.in/notice?id=1", 0],
    ["a last slash and tracking parts", "https://a.in/1/?utm_medium=y#top", 1],
    ["a wrong address on a site with one source", "https://pib.gov.in/notise?id=7", 0],
    ["a wrong address on a site with two", "https://a.in/3", null],
    ["an unknown site", "https://c.in/1", null],
    ["a look-alike site", "https://pib.gov.in.evil.com/notice?id=1", null],
    ["text that is not an address", "see the notice", null],
    ["a script", "javascript:alert(1)", null],
  ])("handles %s", (_name, address, index) => {
    expect(findAddress(address, sources)).toBe(index === null ? null : sources[index]);
  });

  it("skips unknown claims, missing addresses and repeats, and keeps two pages a link", () => {
    const links = makeLinks(2);
    const many = ["https://b.in/1", "https://c.in/1", "https://d.in/1"].map((url) => page(url));
    const list = [finding(1, null), finding(3, many[0].url), finding(0, many[0].url), finding(1, "x", { claim_id: "l-0" }),
      finding(1, many[0].url), finding(1, many[0].url), finding(1, many[1].url), finding(1, many[2].url), finding(2, many[2].url)];
    expect(choosePages(list, many, links).map(({ linkId, page: item }) => [linkId, item.url]))
      .toEqual([["l-0", many[0].url], ["l-0", many[1].url], ["l-1", many[2].url]]);
  });
});

describe("dates on a page", () => {
  it.each([
    "24 SEP 2026", "24 September 2026", "September 24, 2026", "2026-09-24", "24/09/2026", "24-09-2026", "24.9.2026",
    "24th Sept, 2026", "Sep. 24, 2026", "24-Sep-2026", "2026-09-24T10:00:00Z", "Posted On: 24 SEP 2026 6:12PM",
  ])("finds the day in %s", (text) => expect(pageShowsDate(`Notice. ${text} by the Ministry`, "2026-09-24")).toBe(true));

  it.each([
    "25 September 2026", "124 September 2026", "24 September 2025", "24 October 2026", "09/24/2026", "24/09-2026", "24 September 20260", "24 20 26", "",
  ])("does not find it in %j", (text) => expect(pageShowsDate(text, "2026-09-24")).toBe(false));

  it.each(["", "soon", "2026-13-01", "2026-9-24", ".*"])("refuses the day %j", (day) =>
    expect(pageShowsDate("24 September 2026 .* soon", day)).toBe(false));
});

describe("adding quotes to finished links", () => {
  const source = (id: string, extra: Partial<Source> = {}): Source => ({
    id, url: `https://${id}.in`, title: id, publisher: id, publishedAt: "2026-12-20", tier: "news", originId: id, ...extra,
  });
  const says = (sourceId: string, stance: Evidence["stance"], quote = `A long enough quote from ${sourceId}.`): Evidence =>
    ({ sourceId, quote, stance, directness: "states" });
  const link = (evidence: Evidence[], sources: Source[]): RippleLink => ({
    ...makeLinks(1)[0], evidence, ...scoreLink(evidence, sources, now.toISOString()),
  });
  const known = [source("a")];
  const good = link([says("a", "supports")], known);
  const add = (extra: Partial<Source>, item = good, all = known) =>
    addOpposing({ opposing: new Map([["l-0", [says("b", "contradicts")]]]), sources: [source("b", extra)] }, [item], all, now);

  it("disputes a supported link and leaves its score the same", () => {
    expect(good.status).toBe("supported");
    const [changed] = add({}).links;
    expect(changed).toEqual({ ...good, status: "disputed", evidence: [...good.evidence, says("b", "contradicts")] });
  });

  it.each([["13 months old", "2025-11-26"], ["undated", null]])("shows a quote that is %s, but keeps the label", (_name, publishedAt) => {
    const [changed] = add({ publishedAt }).links;
    expect(changed).toMatchObject({ status: "supported", score: good.score });
    expect(changed.evidence).toHaveLength(2);
  });

  it("keeps an unproven link unproven, and shows the quote", () => {
    expect(add({}, link([], [])).links).toMatchObject([{ status: "unproven", score: null, evidence: [{ sourceId: "b" }] }]);
  });

  it("changes nothing without new quotes, or when the link already has the quote", () => {
    expect(addOpposing({ opposing: new Map(), sources: [] }, [good], known, now)).toEqual({ links: [], sources: [] });
    const all = [source("a"), source("b")];
    const already = link([says("a", "supports"), says("b", "contradicts")], all);
    expect(add({}, already, all)).toEqual({ links: [], sources: [] });
  });

  it("keeps the date from Search, and fills it in only when Search had none", () => {
    expect(add({ publishedAt: "2026-09-24" }, good, [...known, source("b", { publishedAt: "2024-01-01" })])).toMatchObject({ sources: [], links: [{ status: "supported" }] });
    const filled = add({ publishedAt: "2026-09-24" }, good, [...known, source("b", { publishedAt: null, originId: "a" })]);
    expect(filled).toMatchObject({ sources: [{ id: "b", publishedAt: "2026-09-24", originId: "a" }], links: [{ status: "disputed" }] });
  });
});
