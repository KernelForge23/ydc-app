"use client";

import { useMemo, useRef } from "react";
import { EvidencePanel } from "@/components/evidence-panel";
import { StatusLabel } from "@/components/status-label";
import type { RippleLink, RippleNode, Source } from "@/lib/ripple/types";

export interface LinkListProps {
  nodes: readonly RippleNode[];
  links: readonly RippleLink[];
  sources: readonly Source[];
  runStartedAt?: string | null;
  isDone: boolean;
  selectedLinkId: string | null;
  onSelectLink: (linkId: string) => void;
  onCloseLink: () => void;
  /** Optional footer slot inside an opened link's evidence panel (used by AskLink in B10). */
  renderFooterSlot?: (link: RippleLink) => React.ReactNode;
}

/**
 * Phone-friendly list version of Ripple's map (shown below 900 px).
 * Links are ordered by level and arrival order; tapping opens evidence inline.
 * Pressing Escape closes the open item and returns focus to its toggle button.
 */
export function LinkList({
  nodes,
  links,
  sources,
  runStartedAt,
  isDone,
  selectedLinkId,
  onSelectLink,
  onCloseLink,
  renderFooterSlot,
}: LinkListProps) {
  const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const { orderedLinks, nodeById } = useMemo(() => {
    const byId = new Map<string, RippleNode>();
    const indexById = new Map<string, number>();
    nodes.forEach((node, index) => {
      byId.set(node.id, node);
      indexById.set(node.id, index);
    });

    const valid = links.filter((l) => byId.has(l.from) && byId.has(l.to));
    valid.sort((a, b) => {
      const aFrom = byId.get(a.from)!;
      const bFrom = byId.get(b.from)!;
      if (aFrom.level !== bFrom.level) return aFrom.level - bFrom.level;
      const aFromIdx = indexById.get(a.from) ?? 0;
      const bFromIdx = indexById.get(b.from) ?? 0;
      if (aFromIdx !== bFromIdx) return aFromIdx - bFromIdx;
      const aTo = byId.get(a.to)!;
      const bTo = byId.get(b.to)!;
      if (aTo.level !== bTo.level) return aTo.level - bTo.level;
      return (indexById.get(a.to) ?? 0) - (indexById.get(b.to) ?? 0);
    });

    return { orderedLinks: valid, nodeById: byId };
  }, [nodes, links]);

  if (nodes.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-card p-6 text-[16px] leading-6 text-quiet">
        Working out what could be affected…
      </div>
    );
  }

  return (
    <section aria-label="Links from event to your costs" className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4">
        {orderedLinks.map((link) => {
          const fromLabel = nodeById.get(link.from)?.label ?? "";
          const toLabel = nodeById.get(link.to)?.label ?? "";
          const isOpen = link.id === selectedLinkId;
          const panelId = `link-list-evidence-${link.id}`;
          const showScore =
            link.score !== null &&
            link.status !== "checking" &&
            link.status !== "unproven";

          return (
            <li
              key={link.id}
              onKeyDown={(e) => {
                if (e.key === "Escape" && isOpen) {
                  e.stopPropagation();
                  onCloseLink();
                  triggerRefs.current.get(link.id)?.focus();
                }
              }}
              className={[
                "overflow-hidden rounded-lg border bg-card",
                isOpen ? "border-accent ring-1 ring-accent" : "border-line",
              ].join(" ")}
            >
              <button
                ref={(el) => {
                  if (el) {
                    triggerRefs.current.set(link.id, el);
                  } else {
                    triggerRefs.current.delete(link.id);
                  }
                }}
                type="button"
                data-link-list-btn={link.id}
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => (isOpen ? onCloseLink() : onSelectLink(link.id))}
                className="flex min-h-[44px] w-full cursor-pointer flex-col gap-2 p-4 text-left hover:bg-page"
              >
                <span className="break-words text-[16px] font-semibold leading-6 text-ink">
                  {fromLabel} → {toLabel}
                </span>

                <span className="flex flex-wrap items-center justify-between gap-2">
                  <StatusLabel status={link.status} />
                  {showScore ? (
                    <span className="text-[14px] font-semibold leading-5 text-ink">
                      {link.score} / 100
                    </span>
                  ) : null}
                </span>

                <span className="break-words text-[14px] leading-5 text-quiet">
                  {link.claim}
                </span>

                <span className="text-[14px] font-medium leading-5 text-accent">
                  {isOpen ? "Hide evidence" : "Show evidence"}
                </span>
              </button>

              {isOpen ? (
                <div id={panelId} className="border-t border-line bg-card">
                  <EvidencePanel
                    link={link}
                    fromLabel={fromLabel}
                    toLabel={toLabel}
                    sources={sources}
                    runStartedAt={runStartedAt}
                    isDone={isDone}
                    embedded
                    announceChanges={false}
                    footerSlot={renderFooterSlot?.(link)}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
