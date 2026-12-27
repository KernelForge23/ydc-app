"use client";

import { useMemo } from "react";
import { ArrowIcon } from "@/components/icons";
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
    <section aria-labelledby="actions-heading">
      <h2 id="actions-heading" className="title">
        What to do this week
      </h2>

      {actions.length > 0 ? (
        <ol className="mt-6 flex flex-col gap-3">
          {actions.map((action, index) => {
            const resolvedLinks = action.linkIds
              .map((linkId) => linkById.get(linkId))
              .filter((link): link is RippleLink => Boolean(link));

            return (
              <li
                key={action.id}
                className="panel station-arrive flex gap-4 p-5 sm:gap-6 sm:p-6"
                style={{ "--delay": `${index * 90}ms` } as React.CSSProperties}
              >
                <span
                  aria-hidden="true"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-signal pt-1 text-[24px] font-extrabold tabular-nums"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="break-words pt-1 text-[20px] font-semibold leading-7">{action.text}</p>

                  {resolvedLinks.length > 0 ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[16px] leading-6">
                      <span className="text-quiet">Based on:</span>
                      {resolvedLinks.map((link) => {
                        const fromLabel = nodeLabelById.get(link.from);
                        const toLabel = nodeLabelById.get(link.to);
                        const style = LINK_STATUS_STYLES[link.status];
                        return (
                          <button
                            key={link.id}
                            type="button"
                            onClick={() => onSelectLink(link.id)}
                            className="group inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 border-line px-3 py-1.5 text-left font-semibold text-accent transition-colors hover:border-accent hover:bg-sky"
                          >
                            <span>
                              {fromLabel && toLabel ? `${fromLabel} → ${toLabel}` : link.claim}{" "}
                              <span className={style.textClass}>({style.mapLabel})</span>
                            </span>
                            <ArrowIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-2 text-[16px] leading-6 text-quiet">
                      Based on: supporting link unavailable.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="panel mt-6 p-6 text-quiet">
          {isCancelled
            ? "Stopped before actions were written. This map is not complete."
            : "No actions suggested because this run did not find enough sourced effects."}
        </p>
      )}

      <p className="mt-4 text-[16px] leading-6 text-quiet">
        Based on public sources. Not financial advice.
      </p>
    </section>
  );
}
