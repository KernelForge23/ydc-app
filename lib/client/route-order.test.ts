import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";
import { orderByRoute } from "./route-order";

const node = (id: string, level: RippleNode["level"]): RippleNode => ({
  id, level, kind: level === 0 ? "event" : "effect", label: id, direction: "up",
});
const link = (from: string, to: string): RippleLink => ({
  id: `${from}-${to}`, from, to, claim: "Claim.", status: "checking", score: null, scoreParts: null, evidence: [],
});
const ids = (nodes: RippleNode[], links: RippleLink[]) => orderByRoute(nodes, links).map((step) => step.link.id);

describe("orderByRoute", () => {
  it("follows one line to its end before the next one starts, in any order of links", () => {
    const expected = ["l-event-freight", "l-freight-oil", "l-oil-bakery", "l-freight-packaging"];
    expect(ids(bakerySample.nodes, bakerySample.links)).toEqual(expected);
    expect(ids(bakerySample.nodes, bakerySample.links.toReversed())).toEqual(expected);
    expect(orderByRoute(bakerySample.nodes, bakerySample.links).map((step) => step.startsBranch)).toEqual([true, false, false, true]);
  });

  it("travels each link once when two lines join", () => {
    const nodes = [node("e", 0), node("a", 1), node("b", 1), node("c", 2), node("d", 3)];
    const steps = orderByRoute(nodes, [link("e", "a"), link("e", "b"), link("a", "c"), link("b", "c"), link("c", "d")]);
    expect(steps.map((step) => step.link.id)).toEqual(["e-a", "a-c", "c-d", "e-b", "b-c"]);
    expect(steps.map((step) => step.joinsLine)).toEqual([false, false, false, false, true]);
  });

  it("survives a circle, a loose line and a missing box", () => {
    const nodes = [node("e", 0), node("a", 1), node("b", 2), node("x", 2), node("y", 3)];
    expect(ids(nodes, [link("e", "a"), link("a", "b"), link("b", "a"), link("x", "y"), link("a", "ghost")])).toEqual(["e-a", "a-b", "b-a", "x-y"]);
    expect(orderByRoute([], [])).toEqual([]);
  });
});
