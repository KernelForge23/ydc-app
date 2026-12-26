"use client";

import { useMemo } from "react";
import { ArrowIcon } from "@/components/icons";
import { StatusLabel, statusWord } from "@/components/status-label";
import { orderByRoute } from "@/lib/client/route-order";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";

export interface LinkBoardProps {
  nodes: readonly RippleNode[];
  links: readonly RippleLink[];
  selectedLinkId: string | null;
  onSelectLink: (linkId: string) => void;
  isStopped?: boolean;
}

/** Every link at a glance, like the board in a station. It opens the same evidence as the map. */
export function LinkBoard({ nodes, links, selectedLinkId, onSelectLink, isStopped }: LinkBoardProps) {
  const steps = useMemo(() => orderByRoute(nodes, links), [nodes, links]);
  if (steps.length === 0) return null;

  return (
    <section
      aria-labelledby="board-heading"
      className="on-blue max-h-[calc(100vh-168px)] overflow-y-auto rounded-2xl bg-night text-card"
    >
      <h2 id="board-heading" className="px-5 pb-3 pt-5 text-[20px] font-extrabold leading-7">
        Evidence on each link
      </h2>
      <ul>
        {steps.map(({ link, from, to }) => {
          const isSelected = link.id === selectedLinkId;
          const hasScore = link.score !== null && link.status !== "checking" && link.status !== "unproven";
          return (
            <li key={link.id} className="border-t border-card/15">
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={`${from.label} to ${to.label}. ${statusWord(link.status, isStopped)}${hasScore ? `, ${link.score}` : ""}.`}
                onClick={() => onSelectLink(link.id)}
                className={[
                  "flex w-full cursor-pointer flex-col gap-1.5 border-l-[7px] px-4 py-3.5 text-left transition-colors",
                  isSelected ? "border-signal bg-card/15" : "border-transparent hover:bg-card/10",
                ].join(" ")}
              >
                <span className="flex items-start gap-2 text-[16px] font-semibold leading-[22px]">
                  <span className="min-w-0 break-words">
                    {from.label}
                    <ArrowIcon className="mx-1.5 -mt-0.5 inline h-4 w-4 text-card/70" />
                    {to.label}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-3">
                  <StatusLabel status={link.status} isStopped={isStopped} onBoard />
                  {hasScore ? <span className="text-[17px] font-extrabold tabular-nums">{link.score}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
