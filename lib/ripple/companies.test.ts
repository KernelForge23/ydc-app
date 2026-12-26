import { beforeEach, describe, expect, it, vi } from "vitest";
import { extract } from "../you/extract";
import { YouError } from "../you/http";
import { financeResearch } from "../you/research";
import { search, type SearchResult } from "../you/search";
import { chooseCompanies, findCompanies, holdsNumbers, namesCode, namesCompany, showsCode } from "./companies";

vi.mock("../you/research", () => ({ financeResearch: vi.fn() }));
vi.mock("../you/extract", () => ({ extract: vi.fn() }));
vi.mock("../you/search", () => ({ search: vi.fn() }));
const researchMock = vi.mocked(financeResearch);
const extractMock = vi.mocked(extract);
const searchMock = vi.mocked(search);

const request = { event: "Strait of Hormuz disruption", businessType: "Bakery", city: "Pune", purchases: ["Edible oil", "Flour"] };
const now = new Date("2026-12-26T12:00:00Z");
const site = (name: string) => `https://${name.toLowerCase().replace(/[^a-z]/g, "")}.example.com/report`;
const QUOTE = "Imports were 45 per cent of the edible oil that we used.";
const company = (name: string, changes = {}) => ({
  name, stock_code: "TEST" as string | null, exposure: "It imports about 45% of its edible oil.",
  quote: QUOTE, quote_url: site(name), ...changes,
});
const page = (url: string) => ({ url, title: "Annual report", snippets: [] as string[] });
const filler = "This is another sentence of the report. ".repeat(30);
const finds = (companies: ReturnType<typeof company>[], sources = companies.map(({ quote_url }) => page(quote_url))) =>
  researchMock.mockResolvedValue({ content: { companies }, sources } as never);
/** What each page says. Pages that are not named here can't be opened. */
const pages = (texts: Record<string, string>) => extractMock.mockImplementation(async (url) => {
  if (!(url in texts)) throw new YouError("extract", "http_error", 502);
  return { url, title: "", text: `${texts[url]} ${filler}` };
});
const good = (name: string) => `${name} reported. ${QUOTE}`;
/** What the search for a quote gives. Nothing by default, so that the page must be opened. */
let proofs: (query: string) => SearchResult[] = () => [];
const result = (url: string, highlights: string[], changes = {}): SearchResult =>
  ({ url, title: "Annual report", description: "", highlights, pageAge: "2026-06-05", ...changes });
/** What the listing search says about each company. */
const listings = (text: (name: string) => string) => searchMock.mockImplementation(async ({ query }) => {
  const name = query.replace(" share NSE BSE code", "");
  if (name === query) return proofs(query);
  return [{ url: "https://stocks.example.com", title: name, description: text(name), pageAge: null, highlights: [] }];
});
const run = (options = {}) => findCompanies(request, { now, ...options });
const names = async () => (await run()).map(({ card }) => card.name);

beforeEach(() => {
  researchMock.mockReset();
  extractMock.mockReset().mockRejectedValue(new YouError("extract", "timeout"));
  searchMock.mockReset();
  proofs = () => [];
  listings(() => "NSE: TEST");
});

describe("finding companies", () => {
  it("gives a card with its checked source", async () => {
    finds([company("Test Oils Ltd")]);
    pages({ [site("Test Oils Ltd")]: good("Test Oils Limited") });
    const [{ card, sources }] = await run();
    expect(card).toEqual({ id: "c-1", name: "Test Oils Ltd", exposure: "It imports about 45% of its edible oil.", sourceIds: [sources[0].id] });
    expect(sources).toMatchObject([{ url: site("Test Oils Ltd"), title: "Annual report", publishedAt: null }]);
  });

  it("asks once, about this event and business, and for no opinion", async () => {
    finds([]);
    expect(await run()).toEqual([]);
    expect(researchMock).toHaveBeenCalledTimes(1);
    const { input } = researchMock.mock.calls[0][0];
    for (const part of ["Strait of Hormuz disruption", "Bakery in Pune", "Edible oil, Flour", "26 December 2026", "no opinion on its shares"]) expect(input).toContain(part);
    expect(extractMock).not.toHaveBeenCalled();
  });

  it("shows three when more pass, and fills a gap with the next one", async () => {
    const all = ["Alpha Oils", "Beta Foods", "Gamma Mills", "Delta Dairy"];
    finds(all.map((name) => company(name)));
    pages(Object.fromEntries(all.map((name) => [site(name), good(name)])));
    expect(await names()).toEqual(all.slice(0, 3));
    pages(Object.fromEntries(all.slice(1).map((name) => [site(name), good(name)])));
    const found = await run();
    expect(found.map(({ card }) => [card.id, card.name])).toEqual([["c-1", "Beta Foods"], ["c-2", "Gamma Mills"], ["c-3", "Delta Dairy"]]);
  });

  it.each([
    ["does not name the company", good("Another Firm")],
    ["does not hold the quote", "Test Oils reported. Imports were 54 per cent of the edible oil that we used."],
    ["is an error page", `404 page not found. ${good("Test Oils")}`],
  ])("gives no card when its page %s", async (_name, text) => {
    finds([company("Test Oils")]);
    pages({ [site("Test Oils")]: text });
    expect(await run()).toEqual([]);
    expect(searchMock.mock.calls.filter(([{ query }]) => query.endsWith("NSE BSE code"))).toEqual([]);
  });

  it("needs no page to be opened when Search has the quote, and keeps its date", async () => {
    finds([company("Test Oils")]);
    proofs = () => [
      result("https://copy.example.com", [`Test Oils said: ${QUOTE}`]),
      result(site("Test Oils"), ["Test Oils annual report.", QUOTE]),
    ];
    const [{ sources }] = await run();
    expect(sources).toMatchObject([{ url: site("Test Oils"), publishedAt: "2026-06-05" }]);
    expect(extractMock).not.toHaveBeenCalled();
  });

  it("may use another page with the same words, but only one about the company", async () => {
    finds([company("Test Oils")]);
    proofs = () => [result("https://other.example.com", [QUOTE]), result("https://copy.example.com", [`Test Oils said: ${QUOTE}`])];
    expect((await run())[0].sources[0].url).toBe("https://copy.example.com");
    proofs = () => [result("https://other.example.com", [QUOTE])];
    expect(await run()).toEqual([]);
  });

  it("does not accept a quote that Search shows only in two halves or with another number", async () => {
    finds([company("Test Oils")]);
    for (const highlights of [["Test Oils: Imports were 45 per cent", "of the edible oil that we used."], [`Test Oils: ${QUOTE.replace("45", "54")}`]]) {
      proofs = () => [result(site("Test Oils"), highlights)];
      expect(await run()).toEqual([]);
    }
  });

  it("proves the sentence of a long quote that is closest to the card", async () => {
    finds([company("Test Oils", { quote: `The year was a good one for all of our many people. ${QUOTE}` })]);
    proofs = (query) => (query === `Test Oils ${QUOTE}` ? [result(site("Test Oils"), [`Test Oils. ${QUOTE}`])] : []);
    expect(await run()).toHaveLength(1);
  });

  it("gives cards only to companies that a search shows as listed", async () => {
    finds([company("Private Oils"), company("Test Oils"), company("Beta Foods")]);
    pages(Object.fromEntries(["Private Oils", "Test Oils", "Beta Foods"].map((name) => [site(name), good(name)])));
    listings((name) => (name === "Private Oils" ? "Unlisted. BSE share price: not listed" : "BSE Code : TEST"));
    expect(await names()).toEqual(["Test Oils", "Beta Foods"]);
    searchMock.mockRejectedValue(new YouError("search", "http_error", 402));
    expect(await names()).toEqual([]);
  });

  it("calls it a timeout, not a cancelled call, when the search is too slow", async () => {
    researchMock.mockImplementation((_input, { signal } = {}) => new Promise((_resolve, reject) => {
      signal!.addEventListener("abort", () => reject(new YouError("finance_research", "cancelled")));
    }));
    await expect(run({ timeLimitMs: 20 })).rejects.toMatchObject({ code: "timeout" });
    await expect(run({ signal: AbortSignal.timeout(20) })).rejects.toMatchObject({ code: "cancelled" });
  });

  it("passes a failure on, for the notice", async () => {
    researchMock.mockRejectedValue(new YouError("finance_research", "timeout"));
    await expect(run()).rejects.toMatchObject({ code: "timeout" });
  });

  it("stops slow pages at its limit and keeps the cards that are ready", async () => {
    finds([company("Slow Oils"), company("Test Oils")]);
    extractMock.mockImplementation((url, { signal } = {}) => url === site("Test Oils")
      ? Promise.resolve({ url, title: "", text: `${good("Test Oils")} ${filler}` })
      : new Promise((_resolve, reject) => { signal!.addEventListener("abort", () => reject(new YouError("extract", "cancelled"))); }));
    expect((await run({ timeLimitMs: 30 })).map(({ card }) => card.name)).toEqual(["Test Oils"]);
  });

  it("gives each card when it is ready, and stops waiting after three", async () => {
    const all = ["Slow Oils", "Alpha Oils", "Beta Foods", "Gamma Mills"];
    finds(all.map((name) => company(name)));
    let wasStopped = false;
    extractMock.mockImplementation((url, { signal } = {}) => url === site("Slow Oils")
      ? new Promise((_resolve, reject) => signal!.addEventListener("abort", () => { wasStopped = true; reject(new YouError("extract", "cancelled")); }))
      : Promise.resolve({ url, title: "", text: `${good(all.find((name) => site(name) === url)!)} ${filler}` }));
    const onFound = vi.fn();
    const found = await run({ onFound });
    expect(found.map(({ card }) => [card.id, card.name])).toEqual([["c-1", "Alpha Oils"], ["c-2", "Beta Foods"], ["c-3", "Gamma Mills"]]);
    expect(onFound.mock.calls.map(([one]) => one)).toEqual(found);
    expect(wasStopped).toBe(true);
  });

  it("gives nothing when the user leaves", async () => {
    const user = new AbortController();
    finds([company("Test Oils")]);
    extractMock.mockImplementation(async () => { user.abort(); throw new YouError("extract", "cancelled"); });
    await expect(run({ signal: user.signal })).rejects.toBeDefined();
  });
});

describe("choosing companies", () => {
  const choose = (...items: ReturnType<typeof company>[]) =>
    chooseCompanies(items, items.map(({ quote_url }) => page(quote_url)));

  it.each([
    ["no source", { quote_url: "" }],
    ["an amount of money", { exposure: "Its raw materials cost ₹555.69 crore.", quote: "Raw materials cost ₹555.69 crore." }],
    ["a quote that is too short", { quote: "Imports: 45%" }],
    ["a number that its quote lacks", { exposure: "It imports 54% of its oil." }],
    ["no stock code", { stock_code: null }],
    ["an empty stock code", { stock_code: " " }],
    ["no sentence", { exposure: " " }],
    ["a rating", { exposure: "Analysts rate it a buy." }],
    ["a rating in quotes", { exposure: 'Brokers have a "sell" rating on it.' }],
    ["a target price", { exposure: "Its target price is 400 rupees." }],
    ["returns", { exposure: "The company gave good returns last year." }],
    ["buying its shares", { exposure: "Many people buy shares of this oil maker." }],
    ["its share price", { exposure: "Its share price fell when oil rose." }],
    ["a promise", { exposure: "Its costs will rise because it imports oil." }],
    ["a web address", { exposure: "It imports oil, see www.example.com for more." }],
  ])("drops a company with %s", (_name, changes) => {
    expect(choose(company("Test Oils", changes))).toEqual([]);
  });

  it.each([
    "It buys palm oil from Malaysia and sells packaged oil in India.",
    "Imported oil is a large share of its raw material costs.",
    "It has a large market share in edible oil and holds three months of stock.",
    "Its investor presentation says it imports most of its oil.",
  ])("keeps an ordinary fact: %s", (exposure) => {
    expect(choose(company("Test Oils", { exposure }))).toMatchObject([{ exposure }]);
  });

  it("drops an address that Research did not list", () => {
    const item = company("Test Oils", { quote_url: "https://invented.example.org/a" });
    expect(chooseCompanies([item], [page("https://real.example.com/b")])).toEqual([]);
  });

  it("keeps the first of two repeats, also under an old name", () => {
    const chosen = choose(company("AWL Agri Business Ltd (formerly Adani Wilmar)"), company("Adani Wilmar Limited"));
    expect(chosen.map(({ name }) => name)).toEqual(["AWL Agri Business Ltd (formerly Adani Wilmar)"]);
  });

  it("cuts a long text only at the end of a sentence", () => {
    const first = `It imports palm oil ${"from many places ".repeat(9)}each year.`;
    expect(choose(company("Test Oils", { exposure: `${first} ${"It also ships flour. ".repeat(8)}` }))[0].exposure.length).toBeLessThanOrEqual(240);
    expect(choose(company("Test Oils", { exposure: `${first} ${"x".repeat(200)}.` }))[0].exposure).toBe(first);
    expect(choose(company("Test Oils", { exposure: "word ".repeat(80) }))[0].exposure).toMatch(/^.{1,239}…$/);
  });
});

describe("checking a page", () => {
  it.each([
    ["Nestlé India Ltd.", "NESTLE INDIA LIMITED reported", true],
    ["Gokul Refoils & Solvent Ltd", "Gokul Refoils and Solvent said", true],
    ["Dr. Oetker India", "Dr Oetker India makes", true],
    ["AWL Agri Business (formerly Adani Wilmar)", "Adani Wilmar's plants", true],
    ["Dr. Reddy's Laboratories", "Dr Reddy’s Laboratories Ltd", true],
    ["AWL Agri Business (NSE: AWL)", "NSE AWL", false],
    ["Adani Wilmar Ltd", "Adani Ports said", false],
    ["ITC Ltd", "The kitchen and pitch", false],
  ])("%s in %j: %s", (name, text, isNamed) => {
    expect(namesCompany(text, name)).toBe(isNamed);
  });

  it.each([
    ["The maker of Good Day said Britannia has enough palm oil", "BRITANNIA", true],
    ["At adani wilmar Ref No: AWL/SECT/2024-25", "AWL", true],
    ["Sharp as an awl, says Britannia", "AWL", false],
    ["Crawl and BAWL", "AWL", false],
    ["Phone 500825", "500825", false],
  ])("stock code in %j for %s: %s", (text, code, isNamed) => {
    expect(namesCode(text, code)).toBe(isNamed);
  });

  // The first texts are from real search results.
  it.each([
    ["Britannia Industries Ltd (NSE: BRITANNIA, BSE: 500825) operates", "BRITANNIA", true],
    ["NSE BSE BSE Code : 500825 NSE Symbol : BRITANNIA EPS", "500825", true],
    ["BSE Code : 500825 NSE Symbol : BRITANNIA EPS", "BRITANNIA", true],
    ["Rating BSE: 0 NSE: Solvent Extraction", "GEF", false],
    ["Files papers with SEBI to list GEF shares on NSE and BSE", "GEF", false],
    ["NSE: ITCHOTELS", "ITC", false],
    ["NSE: M&M", "M&M", true],
  ])("listing in %j for %s: %s", (text, code, isShown) => {
    expect(showsCode(text, code)).toBe(isShown);
  });

  it("reads the bare stock code", () => {
    const codes = ["BRITANNIA", "NSE: BRITANNIA", "BSE 500825", "NSE:M&M / BSE:500520"].map((stock_code) =>
      chooseCompanies([company("Test Oils", { stock_code })], [page(site("Test Oils"))])[0].stockCode);
    expect(codes).toEqual(["BRITANNIA", "BRITANNIA", "500825", "M&M"]);
  });

  it.each([
    ["45 per cent of oil, 1,200 tonnes", "It imports 45% and 1200 tonnes.", true],
    ["45 plants", "It imports 45%.", false],
    ["145% or 4.5%", "It imports 45%.", false],
    ["anything", "It imports most of its oil.", true],
  ])("numbers in %j for %j: %s", (text, sentence, holds) => {
    expect(holdsNumbers(text, sentence)).toBe(holds);
  });
});
