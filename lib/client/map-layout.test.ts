import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { getSavedBakeryRun } from "@/lib/client/saved-run";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";
import {
  LABEL_HEIGHT,
  LABEL_WIDTH,
  MIN_MAP_WIDTH,
  computeMapLayout,
  findProvenRoutes,
  type MapLayout,
} from "./map-layout";

const makeLink = (id: string, from: string, to: string, status: RippleLink["status"] = "supported"): RippleLink => ({
  id, from, to, status, claim: `Claim for ${id}.`, score: status === "checking" || status === "unproven" ? null : 70, scoreParts: null, evidence: [],
});
const makeNode = (id: string, level: RippleNode["level"], label = `Station ${id}`): RippleNode => ({
  id, level, label, kind: level === 0 ? "event" : level === 3 ? "impact" : "effect", direction: "up",
});
const saved = getSavedBakeryRun()!;

const big = {
  nodes: [makeNode("e", 0), makeNode("a", 1), makeNode("b", 1), makeNode("c1", 2), makeNode("c2", 2), makeNode("c3", 2), makeNode("c4", 2), makeNode("d1", 3), makeNode("d2", 3)],
  links: [["e", "a"], ["e", "b"], ["a", "c1"], ["a", "c2"], ["a", "c3"], ["a", "c4"], ["b", "c1"], ["b", "c4"], ["c1", "d1"], ["c2", "d1"], ["c3", "d2"], ["c4", "d2"]]
    .map(([from, to], i) => makeLink(`l${i}`, from, to)),
};
const maps: [string, RippleNode[], RippleLink[]][] = [
  ["the sample", bakerySample.nodes, bakerySample.links],
  ["the saved run", saved.nodes, saved.links],
];

const rects = (layout: MapLayout) => ({
  labels: layout.edges.map((e) => ({ l: e.labelX - LABEL_WIDTH / 2, r: e.labelX + LABEL_WIDTH / 2, t: e.labelY - LABEL_HEIGHT / 2, b: e.labelY + LABEL_HEIGHT / 2 })),
  names: layout.nodes.map((n) => ({ l: n.x - n.nameWidth / 2, r: n.x + n.nameWidth / 2, t: n.nameTop, b: n.nameTop + n.nameHeight })),
});
type Rect = ReturnType<typeof rects>["labels"][number];
const shared = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const touch = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const pairs = <T,>(items: T[]) => items.flatMap((a, i) => items.slice(i + 1).map((b) => [a, b] as const));
const places = (layout: MapLayout) => layout.nodes.map(({ node, x, y, row }) => [node.id, x, y, row]);

describe("computeMapLayout", () => {
  it.each(maps)("keeps every name and label apart and on the map, at any width: %s", (_name, nodes, links) => {
    for (const width of [MIN_MAP_WIDTH, 1000, 1060, 1128, 1200]) {
      const layout = computeMapLayout(nodes, links, width);
      const { labels, names } = rects(layout);
      expect(layout.edges).toHaveLength(links.length);
      expect(layout.width).toBeLessThanOrEqual(width);
      expect(pairs(names).filter(([a, b]) => touch(a, b))).toEqual([]);
      expect(pairs(labels).filter(([a, b]) => touch(a, b))).toEqual([]);
      expect(labels.filter((label) => names.some((name) => touch(label, name)))).toEqual([]);
      for (const box of [...labels, ...names]) {
        expect(box.l).toBeGreaterThanOrEqual(0);
        expect(box.t).toBeGreaterThanOrEqual(0);
        expect(box.r).toBeLessThanOrEqual(layout.width);
        expect(box.b).toBeLessThanOrEqual(layout.height);
      }
    }
  });

  it("covers no label by more than a third on the fullest map we allow", () => {
    for (const width of [MIN_MAP_WIDTH, 1128]) {
      const { labels, names } = rects(computeMapLayout(big.nodes, big.links, width));
      expect(labels).toHaveLength(12);
      for (const label of labels) {
        const covered = [...names, ...labels.filter((other) => other !== label)].reduce((sum, other) => sum + shared(label, other), 0);
        expect(covered / (LABEL_WIDTH * LABEL_HEIGHT)).toBeLessThan(0.34);
      }
    }
  });

  it("untangles lines that would cross", () => {
    const byId = new Map(computeMapLayout(saved.nodes, saved.links).nodes.map((n) => [n.node.id, n]));
    for (const a of saved.links) {
      for (const b of saved.links) {
        const [af, at, bf, bt] = [a.from, a.to, b.from, b.to].map((id) => byId.get(id)!);
        if (af.column === bf.column && at.column === bt.column) expect((af.row - bf.row) * (at.row - bt.row)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("draws a line straight when each station has one neighbour", () => {
    const nodes = [makeNode("e", 0), makeNode("a", 1), makeNode("b", 2), makeNode("c", 3)];
    const layout = computeMapLayout(nodes, [makeLink("1", "e", "a"), makeLink("2", "a", "b"), makeLink("3", "b", "c")]);
    expect(new Set(layout.nodes.map(({ y }) => y)).size).toBe(1);
    expect(layout.edges.every(({ points }) => points.length === 2)).toBe(true);
  });

  it("draws no kinks: every slope is a real one", () => {
    const nodes = [makeNode("e", 0), makeNode("a", 1), makeNode("b", 1), makeNode("c", 2), makeNode("d", 2), makeNode("x", 3), makeNode("y", 3), makeNode("z", 3)];
    const links = [["e", "a"], ["e", "b"], ["a", "c"], ["a", "d"], ["b", "d"], ["c", "x"], ["d", "y"], ["d", "z"]].map(([from, to], i) => makeLink(`${i}`, from, to));
    for (const width of [MIN_MAP_WIDTH, 1000, 1128]) {
      const steps = computeMapLayout(nodes, links, width).edges.flatMap(({ points }) => points.slice(1).map((p, i) => Math.abs(p.y - points[i].y)));
      expect(steps.filter((step) => step > 0 && step < 10)).toEqual([]);
    }
  });

  it("never moves anything when labels change or links come in another order", () => {
    for (const { nodes, links } of [bakerySample, saved, big]) {
      const base = computeMapLayout(nodes, links);
      const changed = computeMapLayout(nodes, links.map((link) => ({ ...link, status: "checking" as const, score: null })).toReversed());
      expect(places(changed)).toEqual(places(base));
      expect(changed.edges.map(({ labelX, labelY, path }) => [labelX, labelY, path])).toEqual(base.edges.map(({ labelX, labelY, path }) => [labelX, labelY, path]));
    }
  });

  it("lets two lines between the same stations run side by side", () => {
    const layout = computeMapLayout([makeNode("a", 0), makeNode("b", 1)], [makeLink("l1", "a", "b"), makeLink("l2", "a", "b", "disputed")]);
    const [first, second] = layout.edges;
    expect(Math.abs(first.points[0].y - second.points[0].y)).toBe(12);
    expect(layout.nodes[0].tracks).toBe(2);
    expect([first.labelX, first.labelY]).not.toEqual([second.labelX, second.labelY]);
  });

  it("survives long words, Hindi, six stations in a column, links that go back and missing boxes", () => {
    const nodes = [
      makeNode("n1", 0, "A".repeat(60)),
      ...Array.from({ length: 6 }, (_, i) => makeNode(`m${i}`, 1, "A very long label explaining freight and shipping pressure in India")),
      makeNode("n3", 2, "खाद्य तेल और मक्खन की कीमत में संभावित बदलाव"),
    ];
    const layout = computeMapLayout(nodes, [
      ...Array.from({ length: 6 }, (_, i) => makeLink(`a${i}`, "n1", `m${i}`)),
      makeLink("on", "m0", "n3"), makeLink("back", "n3", "m1"), makeLink("lost", "n1", "ghost"),
    ]);
    expect(layout.edges).toHaveLength(8);
    expect([...layout.nodes.flatMap(({ x, y }) => [x, y]), ...layout.edges.flatMap(({ labelX, labelY }) => [labelX, labelY]), layout.height].every(Number.isFinite)).toBe(true);
    expect(layout.edges.map(({ path }) => path).join()).not.toContain("NaN");
    expect(pairs(rects(layout).names).filter(([a, b]) => touch(a, b))).toEqual([]);
    expect(computeMapLayout([], []).edges).toEqual([]);
  });
});

describe("findProvenRoutes", () => {
  const nodes = [makeNode("e", 0), makeNode("a", 1), makeNode("b", 1), makeNode("c", 2), makeNode("d", 3)];
  const routes = (...links: RippleLink[]) => findProvenRoutes(computeMapLayout(nodes, links));

  it("runs from the event to the end when every link has evidence", () => {
    const layout = computeMapLayout(nodes, [makeLink("1", "e", "a"), makeLink("2", "a", "c", "limited"), makeLink("3", "c", "d", "disputed")]);
    const [route, ...more] = findProvenRoutes(layout);
    const [start, end] = [layout.nodes[0], layout.nodes.at(-1)!];
    expect(more).toEqual([]);
    expect(route.startsWith(`M ${start.x} `)).toBe(true);
    expect(route).toContain(`L ${end.x} ${end.y}`);
  });

  it("stops where the evidence stops, and never leaves on an unproven link", () => {
    expect(routes(makeLink("1", "e", "a", "unproven"), makeLink("2", "a", "c"))).toEqual([]);
    expect(routes(makeLink("1", "e", "a", "checking"))).toEqual([]);
    const full = routes(makeLink("1", "e", "a"), makeLink("2", "a", "c"))[0];
    const cut = routes(makeLink("1", "e", "a"), makeLink("2", "a", "c", "unproven"))[0];
    expect(cut.length).toBeLessThan(full.length);
  });

  it("ends in a circle, and gives three routes at most", () => {
    expect(routes(makeLink("1", "e", "a"), makeLink("2", "a", "c"), makeLink("3", "c", "a"))).toHaveLength(1);
    const wide = [makeNode("e", 0), ...Array.from({ length: 5 }, (_, i) => makeNode(`x${i}`, 1))];
    expect(findProvenRoutes(computeMapLayout(wide, wide.slice(1).map(({ id }) => makeLink(id, "e", id))))).toHaveLength(3);
  });
});
