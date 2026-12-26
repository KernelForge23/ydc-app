import { expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { extract } from "../you/extract";
import { gatherEvidence } from "./gather-evidence";
import { quoteIsOnPage } from "./quote-check";
import type { RippleLink } from "./types";

// A bakery map that A3 made, kept fixed so that RIPPLE_CACHE=on makes repeats free.
// Without saved replies it costs about $0.06 in You.com credit, and 3 Gemini calls.
const map: [from: string, to: string, claim: string, query: string][] = [
  ["event", "crude", "Strait of Hormuz disruptions may increase global crude oil prices.", "crude oil prices Strait of Hormuz disruption global"],
  ["event", "freight", "Shipping blockages in the Middle East may raise maritime freight rates.", "maritime freight rates Middle East shipping disruption"],
  ["crude", "fuel", "Higher crude oil prices may increase local transport fuel costs.", "fuel prices rise transport India"],
  ["freight", "oil-import", "Higher freight rates may increase the cost of importing edible oils.", "edible oil import shipping costs India"],
  ["crude", "plastic", "Higher crude oil prices may raise plastic packaging material prices.", "plastic packaging material prices India petrochemicals"],
  ["oil-import", "oil-bill", "Increased import costs may raise your oil and fat costs.", "edible oil prices bakery India"],
  ["plastic", "packaging-bill", "Higher plastic packaging material prices may increase your packaging costs.", "bakery packaging material prices India"],
];

it.concurrent("finds evidence for the bakery map", async () => {
  const links = map.map(([from, to, claim]): RippleLink => ({
    id: `l-${from}-${to}`, from: `n-${from}`, to: `n-${to}`, claim, status: "checking", score: null, scoreParts: null, evidence: [],
  }));
  const queries = new Map(links.map(({ id }, index) => [id, map[index][3]]));
  const started = performance.now();
  let first = 0;
  const found = await gatherEvidence({ links, queries }, { send: () => { first ||= performance.now() - started; } });
  const source = new Map(found.sources.map((item) => [item.id, item]));
  const { suggested, kept, notOnPage, unknown, offTopic, extra } = found.quotes;
  console.log(
    [
      ...found.links.flatMap((link) => [
        `\n${link.status.toUpperCase()}${link.score === null ? "" : ` ${link.score}`}  ${link.claim}`,
        ...(link.scoreParts
          ? [`  best source ${link.scoreParts.source} + newest ${link.scoreParts.recency} + independent sources ${link.scoreParts.independence} + directness ${link.scoreParts.directness} = ${link.score}`]
          : []),
        ...link.evidence.flatMap(({ sourceId, quote, stance, directness }) => {
          const { publisher, tier, publishedAt, url } = source.get(sourceId)!;
          return [`  ${stance === "supports" ? "FOR    " : "AGAINST"} (${directness}) "${quote}"`, `          ${publisher}, ${tier}, ${publishedAt ?? "no date"}: ${url}`];
        }),
      ]),
      ...found.notices.map(({ message }) => `NOTICE  ${message}`),
      `\nQUOTES  Gemini suggested ${suggested}, code kept ${kept}. Rejected: ${notOnPage} not on the page, ${unknown} unknown page or link, ${offTopic} off topic, ${extra} repeats.`,
      `TIME    first link after ${(first / 1000).toFixed(1)} s, all after ${((performance.now() - started) / 1000).toFixed(1)} s`,
    ].join("\n"),
  );
  expect(found.links.some(({ evidence }) => evidence.length > 0)).toBe(true);
  for (const { status, score, scoreParts } of found.links) {
    expect(status).not.toBe("checking");
    expect(score).toBe(scoreParts && Object.values(scoreParts).reduce((sum, points) => sum + points, 0));
  }
});

it.concurrent("finds every quote of the bakery sample on its page", async () => {
  const pages = new Map(
    await Promise.all(bakerySample.sources.map(async ({ id, url }) => [id, await extract(url)] as const)),
  );
  const missing = bakerySample.links
    .flatMap(({ evidence }) => evidence)
    .filter(({ sourceId, quote }) => !quoteIsOnPage(quote, pages.get(sourceId)!.text))
    .map(({ sourceId, quote }) => `${sourceId}: ${quote}`);
  expect(missing).toEqual([]);
});
