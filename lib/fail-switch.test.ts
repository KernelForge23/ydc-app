import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { generate } from "./ai/gemini";
import { failsOnPurpose } from "./fail-switch";
import { extract } from "./you/extract";
import { financeResearch, research } from "./you/research";
import { search } from "./you/search";

const fetchMock = vi.fn<typeof fetch>();
const schema = z.object({ ok: z.boolean() });
const calls = {
  search: () => search({ query: "q", count: 1 }),
  extract: () => extract("https://a.in"),
  research: () => research({ input: "q", schema }),
  finance: () => financeResearch({ input: "q", schema }),
  gemini: () => generate({ system: "s", input: {}, schema }),
};
const names = Object.keys(calls) as (keyof typeof calls)[];

beforeEach(() => {
  vi.stubEnv("YDC_API_KEY", "test-key");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock.mockReset().mockImplementation(async () => new Response("{}", { status: 400 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each(names)("makes only %s fail, without a call", async (name) => {
  vi.stubEnv("RIPPLE_FAIL", name);
  await expect(calls[name]()).rejects.toThrow("failed_on_purpose");
  expect(fetchMock).not.toHaveBeenCalled();
  for (const other of names.filter((item) => item !== name)) {
    await expect(calls[other]()).rejects.not.toThrow("failed_on_purpose");
  }
  expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(4);
});

it("reads several names, and ignores unknown or empty ones", () => {
  vi.stubEnv("RIPPLE_FAIL", " Search, gemini ,nonsense,");
  expect(names.filter(failsOnPurpose)).toEqual(["search", "gemini"]);
  vi.stubEnv("RIPPLE_FAIL", "");
  expect(names.filter(failsOnPurpose)).toEqual([]);
});

it("is ignored in production", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("RIPPLE_FAIL", names.join());
  expect(names.filter(failsOnPurpose)).toEqual([]);
});
