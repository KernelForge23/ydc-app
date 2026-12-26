import { describe, expect, it } from "vitest";
import { choosePageText } from "./page-text";
import { cleanText } from "./quote-check";

const seen = "Freight rates to India rose sharply this month.";
const filler = (n: number) => Array.from({ length: n }, (_, i) => `Filler sentence number ${i} about other news.`).join(" ");
const page = (text: string, title = "Story") => ({ url: "https://a.in/x", title, text });

describe("choosing a page's text", () => {
  it("uses the full page when it holds what Search saw", () => {
    const text = `${filler(30)}\n\n**Freight rates** to India rose\nsharply this month. ${filler(5)}`;
    expect(choosePageText(page(text), [seen], 6_000)?.passages).toEqual([cleanText(text)]);
  });

  it.each([
    ["no page", null],
    ["50 characters", page("x".repeat(50))],
    ["a long 404 page", page(`404 Page not found. ${filler(60)}`)],
  ])("falls back to the highlights with %s", (_name, given) => {
    expect(choosePageText(given, [seen], 6_000)?.passages).toEqual([seen]);
  });

  it("trusts a page that opens over older words that Search still holds", () => {
    const { passages, excerpt } = choosePageText(page(filler(60)), [seen], 6_000)!;
    expect(passages).toEqual([filler(60)]);
    expect(excerpt).not.toContain(seen);
  });

  it("without highlights, accepts a real page and drops an error page", () => {
    expect(choosePageText(page(filler(60)), [], 6_000)?.passages).toHaveLength(1);
    for (const words of ["404", "Page not found", "Access denied", "Please enable JavaScript"]) {
      expect(choosePageText(page(`${words}. ${filler(60)}`), [], 6_000)).toBeNull();
      expect(choosePageText(page(filler(60), words), [], 6_000)).toBeNull();
    }
    expect(choosePageText(page("short"), [], 6_000)).toBeNull();
    expect(choosePageText(null, [" "], 6_000)).toBeNull();
  });

  it("never lets a quote join two parts that Search put together", () => {
    const joined = "Traffic is still well below normal. 10 to 16, about 80% below pre-war levels.Data on ships is incomplete.";
    expect(choosePageText(null, [joined], 6_000)?.passages).toEqual([
      "Traffic is still well below normal.", "10 to 16, about 80% below pre-war levels.", "Data on ships is incomplete."]);
  });
});

it("sends the parts around the highlights, whole words only, within the limit", () => {
  const text = `${filler(300)} ${seen} ${filler(300)} Tanker insurance to the Gulf doubled in a week. ${filler(300)}`;
  const { excerpt } = choosePageText(page(text), [seen, "Tanker insurance to the Gulf doubled in a week."], 3_000)!;
  expect(excerpt.length).toBeLessThanOrEqual(3_000);
  expect(excerpt).toContain(seen);
  expect(excerpt).toContain("Tanker insurance to the Gulf doubled in a week.");
  expect(excerpt.split(" [...] ")).toHaveLength(2);
  for (const part of excerpt.split(" [...] ")) expect(` ${text} `).toContain(` ${part} `);
  expect(choosePageText(page(filler(300)), [], 3_000)!.excerpt.length).toBeLessThanOrEqual(3_000);
});
