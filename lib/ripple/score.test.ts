import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { scoreLink } from "./score";
import type { Evidence, Source } from "./types";

const START = "2026-12-26T10:00:00.000Z";
const daysAgo = (days: number) =>
  new Date(Date.parse("2026-12-26") - days * 86_400_000).toISOString().slice(0, 10);
const source = (id: string, extra: Partial<Source> = {}): Source => ({
  id, url: `https://${id}.in`, title: id, publisher: id, publishedAt: daysAgo(0), tier: "official", originId: id, ...extra,
});
const says = (sourceId: string, extra: Partial<Evidence> = {}): Evidence => ({
  sourceId, quote: "A quote that is long enough to count.", stance: "supports", directness: "states", ...extra,
});
const score = (evidence: Evidence[], sources: Source[], startedAt = START) => scoreLink(evidence, sources, startedAt);

it("gives the four sample links their exact scores and labels", () => {
  const results = bakerySample.links.map(({ evidence }) => score(evidence, bakerySample.sources, bakerySample.startedAt));
  expect(results.map(({ status, score: points }) => [status, points])).toEqual([
    ["supported", 75], ["disputed", 83], ["limited", 45], ["unproven", null]]);
  expect(results.map(({ scoreParts }) => scoreParts)).toEqual(bakerySample.links.map(({ scoreParts }) => scoreParts));
});

it.each([[-1, 25], [0, 25], [30, 25], [31, 15], [90, 15], [91, 5], [365, 5], [366, 0], [null, 0]])(
  "gives a source %s days old %i points", (days, points) => {
    const publishedAt = days === null ? null : daysAgo(days);
    expect(score([says("a")], [source("a", { publishedAt })]).scoreParts?.recency).toBe(points);
  });

it("counts days in UTC, whatever the time of day", () => {
  const old = [source("a", { publishedAt: daysAgo(30) })];
  for (const time of ["00:00:00.000Z", "23:59:59.999Z"]) {
    expect(score([says("a")], old, `2026-12-26T${time}`).scoreParts?.recency).toBe(25);
  }
  expect(score([says("a")], [source("a", { publishedAt: "soon" })]).scoreParts?.recency).toBe(0);
});

it.each([["official", 35], ["news", 25], ["trade", 15], ["other", 5]] as const)("gives %s %i points", (tier, points) => {
  expect(score([says("a")], [source("a", { tier })]).scoreParts?.source).toBe(points);
});

describe("labels", () => {
  it("is supported from 60, and limited at 58, the closest score below", () => {
    const others = ["a", "b", "c"].map((id) => source(id, { tier: "other" }));
    expect(score(others.map(({ id }) => says(id, { directness: "implies" })), others)).toMatchObject({ score: 60, status: "supported" });
    const news = ["a", "b"].map((id) => source(id, { tier: "news", publishedAt: null }));
    expect(score(news.map(({ id }) => says(id)), news)).toMatchObject({ score: 58, status: "limited" });
  });

  it.each([[0, "disputed"], [365, "disputed"], [366, "supported"], [null, "supported"]])(
    "with an opposing quote %s days old is %s", (days, status) => {
      const against = source("b", { publishedAt: days === null ? null : daysAgo(days) });
      const result = score([says("a"), says("b", { stance: "contradicts" })], [source("a"), against]);
      expect(result).toMatchObject({ status, score: 85 });
    });

  it.each([
    ["no evidence", [], []],
    ["a source that is missing", [says("ghost")], [source("a")]],
    ["only opposing quotes", [says("a", { stance: "contradicts" })], [source("a")]],
    ["no sources at all", [says("a")], []],
  ])("is unproven with %s", (_name, evidence, sources) => {
    expect(score(evidence, sources)).toEqual({ status: "unproven", score: null, scoreParts: null });
  });
});

describe("points", () => {
  it("reaches 100 with the best evidence, and never more", () => {
    const sources = ["a", "b", "c", "d"].map((id) => source(id));
    expect(score(sources.map(({ id }) => says(id)), sources)).toEqual({
      status: "supported", score: 100, scoreParts: { source: 35, recency: 25, independence: 25, directness: 15 } });
  });

  it("counts three copies of one story once", () => {
    const copies = ["a", "b", "c"].map((id) => source(id, { originId: "same" }));
    expect(score(copies.map(({ id }) => says(id)), copies).scoreParts?.independence).toBe(10);
    expect(score([says("a"), says("a")], [source("a")]).scoreParts?.independence).toBe(10);
  });

  it("gives opposing quotes no points", () => {
    const weak = source("a", { tier: "other", publishedAt: null });
    const alone = score([says("a", { directness: "implies" })], [weak]);
    const both = score([says("a", { directness: "implies" }), says("b", { stance: "contradicts" })], [weak, source("b")]);
    expect(both.scoreParts).toEqual(alone.scoreParts);
  });

  it("gives the same result in any order, and changes nothing it is given", () => {
    const { sources, links } = structuredClone(bakerySample);
    const evidence = links.flatMap((link) => link.evidence);
    const first = score(evidence, sources);
    let seed = 11;
    const shuffle = <T,>(items: T[]) =>
      items.map((item) => [(seed = (seed * 48_271) % 2_147_483_647), item] as const).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
    for (let round = 0; round < 100; round++) expect(score(shuffle(evidence), shuffle(sources))).toEqual(first);
    expect({ sources, links }).toEqual({ sources: bakerySample.sources, links: bakerySample.links });
  });
});
