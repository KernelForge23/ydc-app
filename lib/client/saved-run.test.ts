import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import {
  buildSavedRunJson,
  formatSavedRunDate,
  getSavedBakeryRun,
  parseSavedRun,
} from "./saved-run";

describe("saved-run helpers", () => {
  it("loads the real data/bakery-run.json cleanly with zero checking links and valid references", () => {
    const saved = getSavedBakeryRun();
    expect(saved).not.toBeNull();
    expect(saved?.mode).toBe("saved");
    expect(saved?.links.length).toBeGreaterThan(0);
    expect(saved?.links.every((link) => link.status !== "checking")).toBe(true);

    const sourceIds = new Set(saved?.sources.map((s) => s.id));
    const linkIds = new Set(saved?.links.map((l) => l.id));
    const nodeIds = new Set(saved?.nodes.map((n) => n.id));

    for (const id of saved?.summarySourceIds ?? []) {
      expect(sourceIds.has(id)).toBe(true);
    }
    for (const link of saved?.links ?? []) {
      expect(nodeIds.has(link.from)).toBe(true);
      expect(nodeIds.has(link.to)).toBe(true);
      for (const ev of link.evidence) {
        expect(sourceIds.has(ev.sourceId)).toBe(true);
      }
    }
    for (const action of saved?.actions ?? []) {
      for (const id of action.linkIds) {
        expect(linkIds.has(id)).toBe(true);
      }
    }
    for (const company of saved?.companies ?? []) {
      for (const id of company.sourceIds) {
        expect(sourceIds.has(id)).toBe(true);
      }
    }
  });

  it("accepts a valid saved run and rejects live runs or checking links", () => {
    expect(parseSavedRun(bakerySample)).toEqual(bakerySample);
    expect(parseSavedRun({ ...bakerySample, mode: "live" })).toBeNull();
    expect(
      parseSavedRun({
        ...bakerySample,
        links: [
          {
            ...bakerySample.links[0],
            status: "checking",
            score: null,
            scoreParts: null,
            evidence: [],
          },
        ],
      }),
    ).toBeNull();
    expect(parseSavedRun({ not: "a run" })).toBeNull();
  });

  it("changes only mode to 'saved' and leaves every quote, date, score, and label untouched", () => {
    const liveRun = { ...bakerySample, mode: "live" as const };
    const serialized = buildSavedRunJson(liveRun);
    const reparsed = parseSavedRun(JSON.parse(serialized));

    expect(reparsed).not.toBeNull();
    expect(reparsed?.mode).toBe("saved");
    expect(reparsed?.links).toEqual(liveRun.links);
    expect(reparsed?.sources).toEqual(liveRun.sources);
    expect(reparsed?.actions).toEqual(liveRun.actions);
    expect(reparsed?.notices).toEqual(liveRun.notices);
    expect(reparsed?.summary).toBe(liveRun.summary);
    expect(reparsed?.startedAt).toBe(liveRun.startedAt);
  });

  it("formats startedAt calendar date without timezone shift", () => {
    expect(formatSavedRunDate("2026-12-27T01:30:00.000Z")).toBe("27 Dec 2026");
    expect(formatSavedRunDate("2026-12-26T23:59:59.000Z")).toBe("26 Dec 2026");
    expect(formatSavedRunDate("invalid")).toBe("Date not given");
  });
});
