"use client";

import { useMemo, useRef } from "react";
import { EvidencePanel } from "@/components/evidence-panel";
import { ChevronIcon, EventIcon, ShopIcon } from "@/components/icons";
import { DIRECTION_DISPLAY } from "@/components/ripple-map";
import { LINK_STATUS_STYLES, StatusLabel } from "@/components/status-label";
import { orderByRoute } from "@/lib/client/route-order";
import type { RippleLink, RippleNode, Source } from "@/lib/ripple/types";

export interface LinkListProps {
  nodes: readonly RippleNode[];
  links: readonly RippleLink[];
  sources: readonly Source[];
  runStartedAt?: string | null;
  isDone: boolean;
  /** The run ended before every link was checked. */
  isStopped?: boolean;
  selectedLinkId: string | null;
  onSelectLink: (linkId: string) => void;
  onCloseLink: () => void;
  /** Optional footer slot inside an opened link's evidence panel, for questions. */
  renderFooterSlot?: (link: RippleLink) => React.ReactNode;
  /** Only stations and labels, without the claims. For the example on the start page. */
  isShort?: boolean;
}

/**
 * The map for narrow screens: one metro line from top to bottom. Tapping a link opens its
 * evidence in place. Escape closes it and returns the focus to its button.
 */
export function LinkList({
  nodes,
  links,
  sources,
  runStartedAt,
  isDone,
  isStopped = false,
  selectedLinkId,
  onSelectLink,
  onCloseLink,
  renderFooterSlot,
  isShort = false,
}: LinkListProps) {
  const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const steps = useMemo(() => orderByRoute(nodes, links), [nodes, links]);

  if (nodes.length === 0) {
    return <p className="py-10 text-center text-quiet">Working out what could be affected…</p>;
  }

  return (
    <section aria-label="Links from event to your costs">
      <ol>
        {steps.map(({ link, from, to, startsBranch, joinsLine }, index) => {
          const isOpen = link.id === selectedLinkId;
          const panelId = `link-list-evidence-${link.id}`;
          const hasScore =
            link.score !== null && link.status !== "checking" && link.status !== "unproven";
          const { label, meaning } = LINK_STATUS_STYLES[link.status];
          const next = steps[index + 1];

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
            >
              {startsBranch ? <Stop node={from} isReturn={index > 0} next={link.status} /> : null}

              <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-x-3">
                <span
                  aria-hidden="true"
                  className={`rail rail-${link.status} -my-3 justify-self-center`}
                />
                <div
                  className={[
                    "relative z-10 my-2 rounded-xl border-2 bg-card",
                    isOpen ? "border-accent" : "border-line",
                  ].join(" ")}
                >
                  <button
                    ref={(el) => {
                      if (el) triggerRefs.current.set(link.id, el);
                      else triggerRefs.current.delete(link.id);
                    }}
                    type="button"
                    data-link-list-btn={link.id}
                    aria-expanded={isShort ? undefined : isOpen}
                    aria-controls={isShort ? undefined : panelId}
                    onClick={() => (isOpen ? onCloseLink() : onSelectLink(link.id))}
                    className="flex w-full cursor-pointer flex-col gap-1 rounded-[10px] px-4 py-3 text-left hover:bg-page"
                  >
                    <span className="sr-only">
                      {from.label} → {to.label}
                    </span>
                    <span className="flex flex-wrap items-center justify-between gap-x-2">
                      <StatusLabel status={link.status} isStopped={isStopped} />
                      {hasScore ? (
                        <span className="whitespace-nowrap text-[16px] font-extrabold tabular-nums">
                          {link.score} / 100
                        </span>
                      ) : null}
                    </span>
                    {isShort ? null : (
                      <>
                        <span className="break-words text-[16px] leading-6 text-quiet">
                          {link.claim}
                        </span>
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[16px] font-bold text-accent">
                          {isOpen ? "Hide evidence" : "Show evidence"}
                          <ChevronIcon
                            className={`h-4 w-4 transition-transform ${isOpen ? "-rotate-90" : "rotate-90"}`}
                          />
                        </span>
                      </>
                    )}
                  </button>

                  {isOpen && !isShort ? (
                    <div id={panelId} className="border-t border-line">
                      <EvidencePanel
                        link={link}
                        fromLabel={from.label}
                        toLabel={to.label}
                        sources={sources}
                        runStartedAt={runStartedAt}
                        isDone={isDone}
                        isStopped={isStopped}
                        embedded
                        announceChanges={false}
                        footerSlot={renderFooterSlot?.(link)}
                      />
                    </div>
                  ) : null}
                  {isShort ? <span className="sr-only">{`${label}. ${meaning}`}</span> : null}
                </div>
              </div>

              <Stop
                node={to}
                isReturn={joinsLine}
                next={next && !next.startsBranch ? next.link.status : null}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** One station on the vertical line. */
function Stop({
  node,
  isReturn,
  next,
}: {
  node: RippleNode;
  isReturn: boolean;
  /** The label of the link that leaves here, so that the line runs on without a gap. */
  next: RippleLink["status"] | null;
}) {
  const isEvent = node.kind === "event";
  const isYours = node.kind === "impact";
  const direction = DIRECTION_DISPLAY[node.direction];
  return (
    <div className={`grid grid-cols-[36px_minmax(0,1fr)] gap-x-3 ${isReturn ? "mt-6" : ""}`}>
      <span aria-hidden="true" className="relative flex justify-center">
        {next ? <span className={`rail rail-${next} absolute bottom-0 top-4`} /> : null}
        <span
          className={[
            "relative z-10 grid place-items-center border-[4px] border-ink",
            isEvent
              ? "h-9 w-9 rounded-full bg-signal"
              : isYours
                ? "h-9 w-9 rounded-[10px] bg-accent text-card"
                : "mt-0.5 h-7 w-7 rounded-full bg-card",
          ].join(" ")}
        >
          {isEvent ? (
            <EventIcon className="h-5 w-5" />
          ) : isYours ? (
            <ShopIcon className="h-5 w-5" />
          ) : null}
        </span>
      </span>
      <p className="min-w-0 break-words pb-1 pt-1 leading-6">
        {isReturn ? (
          <span className="text-quiet">Back at </span>
        ) : isEvent ? (
          <span className="block text-[15px] font-bold leading-5 text-quiet">Event</span>
        ) : isYours ? (
          <span className="block text-[15px] font-bold leading-5 text-accent">Your cost</span>
        ) : null}
        <span className="font-bold">{node.label}</span>
        {isReturn || isEvent ? null : (
          <span className="ml-2 whitespace-nowrap text-[16px] text-quiet">
            <span aria-hidden="true">{direction.arrow}</span> {direction.word}
          </span>
        )}
      </p>
    </div>
  );
}
