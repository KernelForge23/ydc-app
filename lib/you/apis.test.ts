import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { answer } from "./answer";
import { extract } from "./extract";
import { financeResearch, research, toOutputSchema } from "./research";
import { search } from "./search";

const fetchMock = vi.fn<typeof fetch>();
const replyWith = (body: unknown) => fetchMock.mockImplementation(async () => Response.json(body));
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0];
  return { url, body: JSON.parse(init!.body as string) };
};

beforeEach(() => {
  vi.stubEnv("YDC_API_KEY", "fake-key");
  vi.stubEnv("RIPPLE_CACHE", "");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("search", () => {
  it("sends the agreed request and tidies the reply", async () => {
    replyWith({
      results: {
        web: [
          { url: "https://a.in/1", title: "A", description: "d", page_age: "2026-12-19T08:50:03", contents: { highlights: ["one", " ", 5] } },
          { url: "https://b.in/2" },
          { url: "https://c.in/3", title: null, page_age: 7, contents: "?" },
          { url: "javascript:alert(1)", title: "bad" },
          { title: "no address" },
          null,
        ],
      },
    });
    const empty = { title: "", description: "", pageAge: null, highlights: [] };
    expect(await search({ query: "q", freshness: "month", country: "IN" })).toEqual([
      { url: "https://a.in/1", title: "A", description: "d", pageAge: "2026-12-19T08:50:03", highlights: ["one"] },
      { url: "https://b.in/2", ...empty },
      { url: "https://c.in/3", ...empty },
    ]);
    expect(sent()).toEqual({
      url: "https://ydc-index.io/v1/search",
      body: { query: "q", count: 6, freshness: "month", country: "IN", extraction: { extraction_mode: "highlights" } },
    });
  });

  it.each([{}, { results: null }, { results: {} }, { results: { web: [] } }, { results: { web: null } }])(
    "returns nothing for %j", async (body) => {
      replyWith(body);
      expect(await search({ query: "q" })).toEqual([]);
    });
});

describe("extract", () => {
  it("asks for Markdown and returns the text", async () => {
    replyWith({ title: "T", contents: { full_page: { markdown: "# Hi" } } });
    expect(await extract("https://a.in/1")).toEqual({ url: "https://a.in/1", title: "T", text: "# Hi" });
    expect(sent()).toEqual({
      url: "https://ydc-index.io/v1/extract",
      body: { url: "https://a.in/1", timeout: 14, full_page: { extraction_formats: ["markdown"] } },
    });
  });

  it.each([{}, { contents: null }, { contents: {} }, { contents: { full_page: null } }, { contents: { full_page: { markdown: null } } }])(
    "returns empty text for %j", async (body) => {
      replyWith(body);
      expect((await extract("https://a.in/1")).text).toBe("");
    });

  it("passes on why a page was refused, without retrying", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ error: { code: "site_blocked", message: "x", retryable: false } }, { status: 502 }));
    await expect(extract("https://a.in/1")).rejects.toMatchObject({ code: "site_blocked", status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("research", () => {
  const schema = z.object({ findings: z.array(z.object({ id: z.string(), url: z.string().nullable() })) });
  const content = { findings: [{ id: "l1", url: null }] };

  it("sends a supported schema and returns checked content with its sources", async () => {
    replyWith({ output: { content, sources: [{ url: "https://a.in/1", title: "A", snippets: ["s"] }, { url: "x" }] } });
    expect(await research({ input: "i", schema })).toEqual({
      content,
      sources: [{ url: "https://a.in/1", title: "A", snippets: ["s"] }],
    });
    const { url, body } = sent();
    expect(url).toBe("https://api.you.com/v1/research");
    expect(body).toMatchObject({ input: "i", research_effort: "standard" });
    expect(body.output_schema).not.toHaveProperty("$schema");
    expect(body.output_schema).toMatchObject({ type: "object", required: ["findings"], additionalProperties: false });
  });

  it("uses the finance address at its deep setting", async () => {
    replyWith({ output: { content } });
    expect(await financeResearch({ input: "i", schema })).toEqual({ content, sources: [] });
    expect(sent()).toMatchObject({
      url: "https://api.you.com/v1/finance_research",
      body: { research_effort: "deep" },
    });
  });

  it("allows Research 60 seconds and Finance Research 90", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    replyWith({ output: { content } });
    await research({ input: "i", schema });
    await financeResearch({ input: "i", schema });
    expect(limit.mock.calls).toEqual([[60_000], [90_000]]);
    limit.mockRestore();
  });

  it("refuses content in the wrong shape", async () => {
    replyWith({ output: { content: "just text", sources: [] } });
    await expect(research({ input: "i", schema })).rejects.toMatchObject({ code: "bad_reply" });
  });

  it.each<[string, z.ZodType]>([
    ["a list", z.array(z.string())],
    ["an optional field", z.object({ a: z.string().optional() })],
    ["a length limit", z.object({ a: z.string().max(5) })],
    ["a nested item limit", z.object({ a: z.object({ b: z.array(z.string()).max(3) }) })],
    ["a web address format", z.object({ a: z.array(z.object({ u: z.url() })) })],
  ])("catches %s in a schema before paying for a call", async (_name, wrong) => {
    expect(() => toOutputSchema(wrong)).toThrow(TypeError);
    await expect(research({ input: "i", schema: wrong })).rejects.toThrow(TypeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("answer", () => {
  it("reads the citation address from source", async () => {
    replyWith({
      answer: "Yes.",
      citations: [{ source: "https://a.in/1", excerpts: ["e"] }, { source: "javascript:x" }, { source: "https://b.in/2" }],
      results: { web: [{ url: "https://a.in/1", title: "A" }] },
    });
    expect(await answer({ query: "q", freshness: "year", country: "IN" })).toEqual({
      text: "Yes.",
      citations: [{ url: "https://a.in/1", excerpts: ["e"] }, { url: "https://b.in/2", excerpts: [] }],
      results: [{ url: "https://a.in/1", title: "A" }],
    });
    expect(sent()).toEqual({
      url: "https://api.you.com/v1/answer",
      body: { query: "q", freshness: "year", country: "IN" },
    });
  });

  it("stays unsourced when nothing is cited", async () => {
    replyWith({ answer: "Maybe.", results: { web: [{ url: "https://a.in/1", title: "A" }] } });
    expect((await answer({ query: "q" })).citations).toEqual([]);
  });

  it("allows 400 characters and refuses 401 or none", async () => {
    replyWith({ answer: "ok" });
    await answer({ query: "x".repeat(400) });
    for (const query of ["x".repeat(401), "", "  "]) {
      await expect(answer({ query })).rejects.toMatchObject({ code: "invalid_request" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
