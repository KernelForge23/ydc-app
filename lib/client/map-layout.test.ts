import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";
import { computeMapLayout } from "./map-layout";

function makeLink(
  id: string,
  from: string,
  to: string,
  status: RippleLink["status"] = "supported",
): RippleLink {
  return {
    id,
    from,
    to,
    claim: `Claim for ${id}.`,
    status,
    score: status === "checking" || status === "unproven" ? null : 70,
    scoreParts: null,
    evidence: [],
  };
}

describe("computeMapLayout", () => {
  it("places bakerySample boxes in columns 0..3 matching the design drawing", () => {
    const layout = computeMapLayout(bakerySample.nodes, bakerySample.links);
    const byId = new Map(layout.nodes.map((n) => [n.node.id, n]));

    expect(byId.get("n-event")?.column).toBe(0);
    expect(byId.get("n-freight")?.column).toBe(1);
    expect(byId.get("n-oil")?.column).toBe(2);
    expect(byId.get("n-packaging")?.column).toBe(2);
    expect(byId.get("n-bakery-oil")?.column).toBe(3);

    expect(byId.get("n-oil")!.row).toBeLessThan(byId.get("n-packaging")!.row);
    // 4 columns: 2*4 + 4*136 + 3*100 = 852 px (fits beside 336 px panel inside 1280 px)
    expect(layout.width).toBe(852);
    expect(layout.edges).toHaveLength(4);
  });

  it("handles 1 link, 12 links, 6 boxes in one column, fan-in, and fan-out without overlap", () => {
    // 1 link
    const single = computeMapLayout(
      bakerySample.nodes.slice(0, 2),
      [bakerySample.links[0]],
    );
    expect(single.edges).toHaveLength(1);
    expect(single.width).toBe(4 * 2 + 136 * 2 + 100);

    // 6 boxes in one column
    const sixNodes: RippleNode[] = Array.from({ length: 6 }, (_, i) => ({
      id: `n-${i}`,
      kind: "effect",
      label: `Effect ${i + 1}`,
      level: 1,
      direction: "up",
    }));
    const sixLayout = computeMapLayout(sixNodes, []);
    for (let i = 1; i < sixNodes.length; i += 1) {
      const prev = sixLayout.nodes.find((n) => n.node.id === `n-${i - 1}`)!;
      const curr = sixLayout.nodes.find((n) => n.node.id === `n-${i}`)!;
      expect(curr.y).toBeGreaterThanOrEqual(prev.y + prev.height + 32);
    }

    // 1 box with 4 lines out and 2 lines ending in 1 box + 12 links total
    const nodes: RippleNode[] = [
      { id: "e", kind: "event", label: "Event", level: 0, direction: "unclear" },
      { id: "a", kind: "effect", label: "Hub A", level: 1, direction: "up" },
      { id: "b", kind: "effect", label: "Hub B", level: 1, direction: "down" },
      { id: "c1", kind: "effect", label: "C1", level: 2, direction: "up" },
      { id: "c2", kind: "effect", label: "C2", level: 2, direction: "up" },
      { id: "c3", kind: "effect", label: "C3", level: 2, direction: "up" },
      { id: "c4", kind: "effect", label: "C4", level: 2, direction: "up" },
      { id: "d1", kind: "impact", label: "Target 1", level: 3, direction: "up" },
      { id: "d2", kind: "impact", label: "Target 2", level: 3, direction: "up" },
    ];
    const links: RippleLink[] = [
      makeLink("l1", "e", "a"),
      makeLink("l2", "e", "b"),
      makeLink("l3", "a", "c1"),
      makeLink("l4", "a", "c2"),
      makeLink("l5", "a", "c3"),
      makeLink("l6", "a", "c4"),
      makeLink("l7", "b", "c1"),
      makeLink("l8", "b", "c4"),
      makeLink("l9", "c1", "d1"),
      makeLink("l10", "c2", "d1"),
      makeLink("l11", "c3", "d2"),
      makeLink("l12", "c4", "d2"),
    ];
    const big = computeMapLayout(nodes, links);
    expect(big.edges).toHaveLength(12);
    expect(big.width).toBe(852);
    for (const edge of big.edges) {
      expect(Number.isFinite(edge.labelX)).toBe(true);
      expect(Number.isFinite(edge.labelY)).toBe(true);
    }
  });

  it("handles 60-character labels, one very long word, and Hindi text safely", () => {
    const nodes: RippleNode[] = [
      { id: "n1", kind: "event", label: "A".repeat(60), level: 0, direction: "unclear" },
      { id: "n2", kind: "effect", label: "A very long label explaining freight and shipping pressure in India", level: 1, direction: "up" },
      { id: "n3", kind: "impact", label: "खाद्य तेल और मक्खन की कीमत में संभावित बदलाव", level: 2, direction: "up" },
    ];
    const layout = computeMapLayout(nodes, [
      makeLink("l1", "n1", "n2"),
      makeLink("l2", "n2", "n3"),
    ]);

    for (const box of layout.nodes) {
      expect(box.height).toBeGreaterThanOrEqual(64);
      expect(Number.isFinite(box.y)).toBe(true);
    }
  });

  it("keeps boxes in the exact same positions regardless of link order or status flips", () => {
    const base = computeMapLayout(bakerySample.nodes, bakerySample.links);
    const reversedLinks = [...bakerySample.links]
      .reverse()
      .map((l) => ({ ...l, status: "checking" as const, score: null }));
    const changed = computeMapLayout(bakerySample.nodes, reversedLinks);

    const coords = (l: typeof base) =>
      l.nodes.map((n) => ({
        id: n.node.id,
        x: n.x,
        y: n.y,
        col: n.column,
        row: n.row,
      }));
    expect(coords(changed)).toEqual(coords(base));

    const flippedLinks = bakerySample.links.map((l) =>
      l.id === "l-freight-oil"
        ? { ...l, status: "disputed" as const }
        : { ...l, status: "supported" as const },
    );
    expect(coords(computeMapLayout(bakerySample.nodes, flippedLinks))).toEqual(
      coords(base),
    );
  });

  it("skips links naming a missing box without crashing and is deterministic", () => {
    const withBroken = [
      ...bakerySample.links,
      makeLink("l-missing-to", "n-event", "does-not-exist"),
      makeLink("l-missing-from", "ghost", "n-oil"),
    ];
    const first = computeMapLayout(bakerySample.nodes, withBroken);
    const second = computeMapLayout(bakerySample.nodes, withBroken);

    expect(first).toEqual(second);
    expect(first.edges).toHaveLength(bakerySample.links.length);
  });

  it("nudges colliding labels along their own curves", () => {
    const nodes: RippleNode[] = [
      { id: "a", kind: "event", label: "Source", level: 0, direction: "unclear" },
      { id: "b", kind: "effect", label: "Target", level: 1, direction: "up" },
    ];
    const layout = computeMapLayout(nodes, [
      makeLink("l1", "a", "b", "supported"),
      makeLink("l2", "a", "b", "disputed"),
    ]);
    expect(layout.edges).toHaveLength(2);
    expect(layout.edges[0].labelT).not.toBe(layout.edges[1].labelT);
  });
});
