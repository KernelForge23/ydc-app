import type { RippleLink, RippleNode } from "@/lib/ripple/types";

export interface RouteStep {
  link: RippleLink;
  from: RippleNode;
  to: RippleNode;
  /** True when this link does not carry on from the one before it. */
  startsBranch: boolean;
  /** True when an earlier link already led to the same box. */
  joinsLine: boolean;
}

/**
 * The links in the order you would travel them: one line from the event to its end, then
 * back to where the next one splits off. Links that name a missing box are left out.
 */
export function orderByRoute(
  nodes: readonly RippleNode[],
  links: readonly RippleLink[],
): RouteStep[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const place = new Map(nodes.map((node, index) => [node.id, index]));
  const byTarget = (a: RippleLink, b: RippleLink) => place.get(a.to)! - place.get(b.to)!;
  const left = new Set(links.filter((link) => byId.has(link.from) && byId.has(link.to)));

  const steps: RouteStep[] = [];
  const reached = new Set<string>();
  const travel = (id: string) => {
    reached.add(id);
    for (const link of [...left].filter(({ from }) => from === id).sort(byTarget)) {
      if (!left.delete(link)) continue;
      const joinsLine = reached.has(link.to);
      steps.push({
        link,
        from: byId.get(link.from)!,
        to: byId.get(link.to)!,
        startsBranch: steps.at(-1)?.link.to !== link.from,
        joinsLine,
      });
      if (!joinsLine) travel(link.to);
    }
  };

  for (const { id } of nodes.toSorted((a, b) => a.level - b.level)) if (!reached.has(id)) travel(id);
  return steps;
}
