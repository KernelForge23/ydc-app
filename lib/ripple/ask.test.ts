import { beforeEach, describe, expect, it, vi } from "vitest";
import { answer, type AnswerResult } from "../you/answer";
import { askAboutLink, asksForShareAdvice, writeQuery } from "./ask";
import { askAnswerSchema } from "./schema";

vi.mock("../you/answer", async (original) => ({
  ...(await original<typeof import("../you/answer")>()), answer: vi.fn(),
}));
const answerMock = vi.mocked(answer);

const request = {
  question: "Did India cut the import duty on edible oil?",
  claim: "Higher import costs may increase your edible oil costs.",
  event: "Shipping disruption", city: "Pune",
};
const PIB = "https://www.pib.gov.in/duty?id=1";
const replies = (changes: Partial<AnswerResult> = {}) => answerMock.mockResolvedValue({
  text: "Yes. It was cut in September 2026. [[1]]",
  citations: [{ url: PIB, excerpts: ["The duty was **cut** to 5%."] }],
  results: [{ url: `${PIB}#top`, title: "Duty notice" }],
  ...changes,
});
beforeEach(() => { answerMock.mockReset(); replies(); });

describe("the answer", () => {
  it("gives plain text with the page it cites", async () => {
    expect(await askAboutLink(request)).toEqual({
      text: "Yes. It was cut in September 2026.",
      sources: [{ url: PIB, title: "Duty notice", excerpt: "The duty was cut to 5%." }],
    });
    expect(answerMock).toHaveBeenCalledWith(
      { query: "Did India cut the import duty on edible oil? (About: Higher import costs may increase your edible oil costs. City: Pune)", freshness: "year", country: "IN" },
      {},
    );
  });

  it("has no sources when nothing is cited, even if pages were found", async () => {
    replies({ citations: [] });
    expect((await askAboutLink(request)).sources).toEqual([]);
  });

  it("names the publisher when a cited page has no title, and gives null for no excerpt", async () => {
    replies({ citations: [{ url: PIB, excerpts: [] }], results: [] });
    expect((await askAboutLink(request)).sources).toEqual([{ url: PIB, title: "Press Information Bureau", excerpt: null }]);
  });

  // All but the last are from real replies.
  it.each([
    ["e report expect retail prices to fall", "…report expect retail prices to fall"],
    ["ुधवार को ड्यूटी घटाई", "…को ड्यूटी घटाई"],
    ["coconut oil can be a choice", "…coconut oil can be a choice"],
    ["The duty was cut", "The duty was cut"],
    ["भारत ने ड्यूटी घटाई", "भारत ने ड्यूटी घटाई"],
    ["", null],
  ])("starts the excerpt %j cleanly", async (excerpt, shown) => {
    replies({ citations: [{ url: PIB, excerpts: [excerpt] }] });
    expect((await askAboutLink(request)).sources[0].excerpt).toBe(shown);
  });

  it("lists each page once, and five at most", async () => {
    const urls = [PIB, `${PIB}#part`, ...Array.from({ length: 7 }, (_, i) => `https://example.com/${i}`)];
    replies({ citations: urls.map((url) => ({ url, excerpts: ["word ".repeat(200)] })) });
    const { sources } = await askAboutLink(request);
    expect(sources.map(({ url }) => url)).toEqual([PIB, ...urls.slice(2, 6)]);
    expect(sources.every(({ excerpt }) => excerpt!.length <= 300)).toBe(true);
  });

  it("removes Markdown marks and citation numbers, and keeps the lines", async () => {
    replies({ text: "## Duty\n\nIt fell from **10%** to 5% [1], see [the notice](https://a.example.com) [[2]](https://b.example.com).\n\n- Palm oil [1, 2]\n* Soy oil\n---\n" });
    expect((await askAboutLink(request)).text).toBe("Duty\nIt fell from 10% to 5%, see the notice.\n• Palm oil\n• Soy oil");
  });

  it("keeps HTML as text, in the agreed format", async () => {
    replies({ text: "<script>alert(1)</script> Yes" });
    const reply = await askAboutLink(request);
    expect(reply.text).toBe("<script>alert(1)</script> Yes");
    expect(askAnswerSchema.safeParse(reply).success).toBe(true);
  });

  it.each(["", "  \n ", "[[1]]"])("fails when the answer is %j", async (text) => {
    replies({ text });
    await expect(askAboutLink(request)).rejects.toMatchObject({ code: "bad_reply" });
  });
});

describe("the query", () => {
  it.each([
    ["everything at its longest", { question: "q".repeat(200), claim: "claim ".repeat(33), city: "c".repeat(200) }],
    ["a long question", { question: "q".repeat(200), claim: "claim ".repeat(33), city: "Pune" }],
  ])("fits into 400 characters with the whole question: %s", (_name, parts) => {
    const query = writeQuery({ ...request, ...parts });
    expect(query.length).toBeLessThanOrEqual(400);
    expect(query.startsWith(`${parts.question} (About: claim`)).toBe(true);
    expect(query).toMatch(/claim…\. City: c?P?/);
  });
});

describe("share advice", () => {
  it.each([
    "Should I buy shares of AWL?", "What is the share price of Britannia?", "Is this a good time to invest?",
    "Should I buy Britannia stock?", "Which stocks gain from this?", "Give me a stock tip", "क्या मुझे शेयर खरीदने चाहिए?",
  ])("declines: %s", (question) => expect(asksForShareAdvice(question)).toBe(true));

  it.each([
    "Should I buy more flour stock?", "How long can I hold stock of oil?", "Is India's oil stock low?",
    "What share of palm oil is imported?", "Will Britannia raise prices?", "Did India cut the duty?",
  ])("answers: %s", (question) => expect(asksForShareAdvice(question)).toBe(false));
});
