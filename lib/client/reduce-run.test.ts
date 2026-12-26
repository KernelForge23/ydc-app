import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { applyEvent } from "./reduce-run";

describe("applyEvent", () => {
  it("creates an empty live run on start without mutating the request", () => {
    const req = { ...bakerySample.request, purchases: ["Flour"] };
    const run = applyEvent(null, {
      type: "start",
      id: "run-1",
      startedAt: "2026-12-26T10:00:00.000Z",
      request: req,
    });

    req.purchases.push("Sugar");

    expect(run).toEqual({
      id: "run-1",
      mode: "live",
      startedAt: "2026-12-26T10:00:00.000Z",
      request: { ...bakerySample.request, purchases: ["Flour"] },
      summary: "",
      summarySourceIds: [],
      nodes: [],
      links: [],
      sources: [],
      actions: [],
      companies: [],
      notices: [],
    });
  });

  it("ignores non-start events before start", () => {
    expect(
      applyEvent(null, { type: "summary", text: "Hello", sourceIds: [] }),
    ).toBeNull();
    expect(
      applyEvent(null, { type: "node", node: bakerySample.nodes[0] }),
    ).toBeNull();
    expect(applyEvent(null, { type: "done" })).toBeNull();
  });

  it("replaces a link with a known id in the exact same position without mutating previous state", () => {
    let run = applyEvent(null, {
      type: "start",
      id: "run-1",
      startedAt: "2026-12-26T10:00:00.000Z",
      request: bakerySample.request,
    });
    run = applyEvent(run, { type: "link", link: bakerySample.links[0] });
    run = applyEvent(run, {
      type: "link",
      link: {
        ...bakerySample.links[1],
        status: "checking",
        score: null,
        scoreParts: null,
        evidence: [],
      },
    });
    run = applyEvent(run, { type: "link", link: bakerySample.links[2] });

    const before = run!;
    const updated = applyEvent(before, {
      type: "link",
      link: bakerySample.links[1],
    })!;

    expect(updated.links.map((l) => l.id)).toEqual([
      bakerySample.links[0].id,
      bakerySample.links[1].id,
      bakerySample.links[2].id,
    ]);
    expect(updated.links[1].status).toBe("disputed");
    expect(before.links[1].status).toBe("checking");
    expect(updated).not.toBe(before);
    expect(updated.links).not.toBe(before.links);
  });

  it("sets summary, upserts companies/actions/notices/sources/nodes, and leaves done/error unchanged", () => {
    let run = applyEvent(null, {
      type: "start",
      id: "run-2",
      startedAt: "2026-12-26T10:00:00.000Z",
      request: bakerySample.request,
    });
    run = applyEvent(run, { type: "source", source: bakerySample.sources[0] });
    run = applyEvent(run, {
      type: "summary",
      text: bakerySample.summary,
      sourceIds: ["s-businessline"],
    });
    run = applyEvent(run, { type: "node", node: bakerySample.nodes[0] });
    run = applyEvent(run, { type: "action", action: bakerySample.actions[0] });
    run = applyEvent(run, {
      type: "company",
      company: {
        id: "c-1",
        name: "Example Foods",
        exposure: "Uses imported palm oil.",
        sourceIds: ["s-businessline"],
      },
    });
    run = applyEvent(run, {
      type: "company",
      company: {
        id: "c-1",
        name: "Example Foods Ltd",
        exposure: "Updated exposure.",
        sourceIds: ["s-businessline"],
      },
    });
    run = applyEvent(run, { type: "notice", notice: bakerySample.notices[0] });

    expect(run?.summary).toBe(bakerySample.summary);
    expect(run?.summarySourceIds).toEqual(["s-businessline"]);
    expect(run?.companies).toHaveLength(1);
    expect(run?.companies[0].name).toBe("Example Foods Ltd");

    expect(applyEvent(run, { type: "done" })).toBe(run);
    expect(applyEvent(run, { type: "error", message: "boom" })).toBe(run);
  });
});
