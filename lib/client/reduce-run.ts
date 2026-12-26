import type { RippleRun, RippleStreamEvent } from "@/lib/ripple/types";

function upsertById<T extends { id: string }>(items: T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id);
  if (index === -1) {
    return [...items, next];
  }
  const copy = items.slice();
  copy[index] = next;
  return copy;
}

/**
 * Pure reducer: applies one validated stream event and returns a new RippleRun.
 * Never mutates the previous run. Known IDs replace in place; new IDs append.
 * `done` and `error` leave the run untouched because the hook owns run phase.
 */
export function applyEvent(
  run: RippleRun | null,
  event: RippleStreamEvent,
): RippleRun | null {
  switch (event.type) {
    case "start":
      return {
        id: event.id,
        mode: "live",
        startedAt: event.startedAt,
        request: {
          event: event.request.event,
          businessType: event.request.businessType,
          city: event.request.city,
          purchases: [...event.request.purchases],
        },
        summary: "",
        summarySourceIds: [],
        nodes: [],
        links: [],
        sources: [],
        actions: [],
        companies: [],
        notices: [],
      };
    case "summary":
      if (!run) return null;
      return {
        ...run,
        summary: event.text,
        summarySourceIds: [...event.sourceIds],
      };
    case "node":
      if (!run) return null;
      return { ...run, nodes: upsertById(run.nodes, event.node) };
    case "source":
      if (!run) return null;
      return { ...run, sources: upsertById(run.sources, event.source) };
    case "link":
      if (!run) return null;
      return { ...run, links: upsertById(run.links, event.link) };
    case "action":
      if (!run) return null;
      return { ...run, actions: upsertById(run.actions, event.action) };
    case "company":
      if (!run) return null;
      return { ...run, companies: upsertById(run.companies, event.company) };
    case "notice":
      if (!run) return null;
      return { ...run, notices: upsertById(run.notices, event.notice) };
    case "done":
    case "error":
      return run;
  }
}
