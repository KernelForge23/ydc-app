import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import {
  askAnswerSchema,
  rippleRequestSchema,
  rippleRunSchema,
  streamEventSchema,
} from "./schema";

describe("shared format", () => {
  it("accepts the bakery sample", () => {
    expect(rippleRunSchema.parse(bakerySample)).toEqual(bakerySample);
  });
  it("trims input and rejects blank, long or too many values", () => {
    const ok = { event: " Hormuz ", businessType: "Bakery", city: "Pune", purchases: [] };
    expect(rippleRequestSchema.parse(ok).event).toBe("Hormuz");
    expect(rippleRequestSchema.safeParse({ ...ok, event: "   " }).success).toBe(false);
    expect(rippleRequestSchema.safeParse({ ...ok, city: "x".repeat(201) }).success).toBe(false);
    expect(rippleRequestSchema.safeParse({ ...ok, purchases: Array(6).fill("a") }).success).toBe(false);
  });
  it("rejects unknown events and unsafe links", () => {
    expect(streamEventSchema.safeParse({ type: "surprise" }).success).toBe(false);
    const url = "javascript:alert(1)";
    const source = { ...bakerySample.sources[0], url };
    expect(streamEventSchema.safeParse({ type: "source", source }).success).toBe(false);
    const answer = { text: "Yes.", sources: [{ url, title: "", excerpt: null }] };
    expect(askAnswerSchema.safeParse(answer).success).toBe(false);
  });
  it("accepts a missing date but rejects impossible ones", () => {
    const withDate = (publishedAt: string | null) =>
      streamEventSchema.safeParse({
        type: "source",
        source: { ...bakerySample.sources[0], publishedAt },
      }).success;
    expect(withDate(null)).toBe(true);
    expect(withDate("2026-12-11")).toBe(true);
    expect(withDate("2026-02-30")).toBe(false);
    expect(withDate("2026-13-45")).toBe(false);
  });
});
