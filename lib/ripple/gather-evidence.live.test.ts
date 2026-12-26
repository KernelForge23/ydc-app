import { expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { extract } from "../you/extract";
import { bakeryLinks, bakeryQueries } from "./bakery-map.fixture";
import { gatherEvidence } from "./gather-evidence";
import { quoteIsOnPage } from "./quote-check";

// RIPPLE_CACHE=on makes repeats free. Without saved replies it costs about $0.06 in You.com credit, and 3 Gemini calls.

it.concurrent("finds evidence for the bakery map", async () => {
  const started = performance.now();
  let first = 0;
  const found = await gatherEvidence({ links: bakeryLinks, queries: bakeryQueries }, { send: () => { first ||= performance.now() - started; } });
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
