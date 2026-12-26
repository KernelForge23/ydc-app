"use client";

import { useMemo } from "react";
import { LINK_STATUS_STYLES } from "@/components/status-label";
import type { Action, RippleLink, RippleNode } from "@/lib/ripple/types";

export interface ActionListProps {
  actions: readonly Action[];
  links: readonly RippleLink[];
  nodes: readonly RippleNode[];
  isDone: boolean;
  isCancelled: boolean;
  onSelectLink: (linkId: string) => void;
}

export function ActionList({
  actions,
  links,
  nodes,
  isDone,
  isCancelled,
  onSelectLink,
}: ActionListProps) {
  const linkById = useMemo(() => {
    const map = new Map<string, RippleLink>();
    for (const link of links) {
      map.set(link.id, link);
    }
    return map;
  }, [links]);

  const nodeLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of nodes) {
      map.set(node.id, node.label);
    }
    return map;
  }, [nodes]);

  if (actions.length === 0 && !isDone && !isCancelled) {
    return null;
  }

  return (
    <section
      aria-labelledby="actions-heading"
      className="flex flex-col gap-4 rounded-lg border border-line bg-card p-6"
    >
      <h2
        id="actions-heading"
        className="text-[18px] font-semibold leading-7 text-ink"
      >
        What to do this week
      </h2>

      {actions.length > 0 ? (
        <ol className="flex flex-col gap-4">
          {actions.map((action, index) => {
            const resolvedLinks = action.linkIds
              .map((linkId) => linkById.get(linkId))
              .filter((link): link is RippleLink => Boolean(link));

            return (
              <li
                key={action.id}
                className="flex flex-col gap-2 rounded-lg border border-line bg-page p-4"
              >
                <p className="text-[16px] leading-6 text-ink">
                  <span className="mr-2 font-semibold text-ink">
                    {index + 1}.
                  </span>
                  {action.text}
                </p>

                {resolvedLinks.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 text-[14px] leading-5">
                    <span className="font-medium text-quiet">Based on:</span>
                    {resolvedLinks.map((link) => {
                      const fromLabel = nodeLabelById.get(link.from);
                      const toLabel = nodeLabelById.get(link.to);
                      const linkName =
                        fromLabel && toLabel
                          ? `${fromLabel} → ${toLabel}`
                          : link.claim;
                      const style = LINK_STATUS_STYLES[link.status];

                      return (
                        <button
                          key={link.id}
                          type="button"
                          onClick={() => onSelectLink(link.id)}
                          className="min-h-[44px] cursor-pointer rounded-lg border border-line bg-card px-2 py-2 text-left text-[14px] font-medium leading-5 text-accent hover:border-accent min-[900px]:min-h-[36px] min-[900px]:py-1"
                        >
                          {linkName}{" "}
                          <span className={style.textClass}>
                            ({style.mapLabel})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[14px] leading-5 text-quiet">
                    Based on: supporting link unavailable.
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      ) : isCancelled ? (
        <p className="text-[16px] leading-6 text-quiet">
          Stopped before actions were written. This map is not complete.
        </p>
      ) : (
        <p className="text-[16px] leading-6 text-quiet">
          No actions suggested because this run did not find enough sourced
          effects.
        </p>
      )}

      <p className="border-t border-line pt-4 text-[14px] leading-5 text-quiet">
        Based on public sources. Not financial advice.
      </p>
    </section>
  );
}
