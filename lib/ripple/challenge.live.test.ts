import { expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { bakeryLinks, bakeryQueries } from "./bakery-map.fixture";
import { addOpposing, challengeLinks } from "./challenge";
import { gatherEvidence } from "./gather-evidence";

// Costs about $0.06 in You.com credit without saved replies, and about 6 Gemini calls.
it("looks for opposing evidence on the bakery map", async () => {
  const now = new Date();
  const map = { links: bakeryLinks, queries: bakeryQueries };
  const started = performance.now();
  let took = 0;
  const [found, challenge] = await Promise.all([
    gatherEvidence(map, { now }),
    challengeLinks(map, bakerySample.request, { now }).finally(() => { took = performance.now() - started; }),
  ]);
  const changed = addOpposing(challenge, found.links, found.sources, now);
  const sources = new Map([...found.sources, ...changed.sources].map((item) => [item.id, item]));
  const latest = new Map([...found.links, ...changed.links].map((link) => [link.id, link]));
  console.log(
    [
      ...found.links.flatMap(({ id, status, score, claim }) => [
        `\n${status} ${score ?? ""} -> ${latest.get(id)!.status} ${latest.get(id)!.score ?? ""}  ${claim}`,
        ...latest.get(id)!.evidence.filter(({ stance }) => stance === "contradicts").flatMap(({ quote, sourceId }) => {
          const { publisher, tier, publishedAt, url } = sources.get(sourceId)!;
          return [`  AGAINST "${quote}"`, `          ${publisher}, ${tier}, ${publishedAt ?? "no date"}: ${url}`];
        }),
      ]),
      `\nQUOTES  ${JSON.stringify(challenge.quotes)}`,
      `TIME    ${(took / 1_000).toFixed(1)} s for the opposing evidence`,
    ].join("\n"),
  );
  for (const { status, evidence } of latest.values()) {
    if (status === "disputed") expect(evidence.some(({ stance }) => stance === "contradicts")).toBe(true);
  }
});
