import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleRun, RippleStreamEvent } from "@/lib/ripple/types";
import {
  buildPracticeEvents,
  createPracticeResponse,
  isPracticeModeEnabled,
} from "./practice-stream";
import { readRippleStream } from "./read-stream";
import { applyEvent } from "./reduce-run";

describe("practice-stream", () => {
  it("replays bakerySample through readRippleStream and applyEvent with exact boxes, links, sources, actions, and notices", async () => {
    const response = createPracticeResponse({
      delayMs: 0,
      awkwardChunks: true,
      startedAt: bakerySample.startedAt,
    });

    let run: RippleRun | null = null;
    const seenEvents: RippleStreamEvent[] = [];
    const result = await readRippleStream(response, (event) => {
      seenEvents.push(event);
      run = applyEvent(run, event);
    });

    expect(result).toEqual({ outcome: "done", skippedLines: 0 });
    expect(run).not.toBeNull();
    expect(run!.nodes).toEqual(bakerySample.nodes);
    expect(run!.links).toEqual(bakerySample.links);
    expect(run!.sources).toEqual(bakerySample.sources);
    expect(run!.actions).toEqual(bakerySample.actions);
    expect(run!.notices).toEqual(bakerySample.notices);
    expect(run!.summary).toBe(bakerySample.summary);
    expect(run!.summarySourceIds).toEqual(bakerySample.summarySourceIds);

    // Confirms the disputed link progressed checking -> supported -> disputed
    const freightOilHistory = seenEvents
      .filter(
        (e): e is Extract<RippleStreamEvent, { type: "link" }> =>
          e.type === "link" && e.link.id === "l-freight-oil",
      )
      .map((e) => e.link.status);
    expect(freightOilHistory).toEqual(["checking", "supported", "disputed"]);
  });

  it("emits sources before summary and nodes before checking links", () => {
    const events = buildPracticeEvents(bakerySample);
    expect(events[0].type).toBe("start");
    expect(events[events.length - 1].type).toBe("done");

    const summaryIndex = events.findIndex((e) => e.type === "summary");
    const firstSourceIndex = events.findIndex((e) => e.type === "source");
    expect(firstSourceIndex).toBeGreaterThan(0);
    expect(firstSourceIndex).toBeLessThan(summaryIndex);

    const firstNodeIndex = events.findIndex((e) => e.type === "node");
    const firstLinkIndex = events.findIndex((e) => e.type === "link");
    expect(firstNodeIndex).toBeLessThan(firstLinkIndex);
  });

  it("always disables practice mode in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_RIPPLE_PRACTICE", "1");
    try {
      expect(isPracticeModeEnabled()).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_RIPPLE_PRACTICE", "1");
    try {
      expect(isPracticeModeEnabled()).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
