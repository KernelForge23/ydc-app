"use client";

import { useMemo } from "react";
import {
  LINK_STATUS_STYLES,
  type LinkStatusStyle,
} from "@/components/status-label";
import {
  computeMapLayout,
  type MapSpacingPreset,
} from "@/lib/client/map-layout";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";

export interface RippleMapProps {
  nodes: readonly RippleNode[];
  links: readonly RippleLink[];
  selectedLinkId: string | null;
  onSelectLink: (linkId: string) => void;
  spacing?: MapSpacingPreset;
  /** Optional caption shown below the map canvas. */
  hint?: string;
}

const DIRECTION_DISPLAY: Record<
  RippleNode["direction"],
  { arrow: string; word: string }
> = {
  up: { arrow: "↑", word: "up" },
  down: { arrow: "↓", word: "down" },
  unclear: { arrow: "—", word: "unclear" },
};

function describeLinkForScreenReader(
  fromLabel: string,
  toLabel: string,
  link: RippleLink,
  style: LinkStatusStyle,
): string {
  const statusPart =
    link.score !== null && link.status !== "checking" && link.status !== "unproven"
      ? `${style.label}, score ${link.score}`
      : style.label;
  return `${fromLabel} to ${toLabel}. ${statusPart}. Open evidence.`;
}

function nodeClasses(kind: RippleNode["kind"]): string {
  if (kind === "event") {
    return "border-2 border-accent bg-accent/5 text-ink shadow-sm";
  }
  if (kind === "impact") {
    return "border border-field border-l-4 border-l-ink bg-page text-ink shadow-sm";
  }
  return "border border-line bg-card text-ink shadow-sm";
}

export function RippleMap({
  nodes,
  links,
  selectedLinkId,
  onSelectLink,
  spacing = "standard",
  hint = "Select any link to open its evidence.",
}: RippleMapProps) {
  const layout = useMemo(
    () => computeMapLayout(nodes, links, spacing),
    [nodes, links, spacing],
  );

  if (nodes.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-card p-6 text-[16px] leading-6 text-quiet">
        Working out what could be affected…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border border-line bg-card p-3">
        <div
          className="relative mx-auto"
          style={{
            width: `${layout.width}px`,
            height: `${layout.height}px`,
          }}
          role="group"
          aria-label="Cause and effect map"
        >
          {/* Single SVG layer for all curves and invisible wide hit areas */}
          <svg
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            fill="none"
            className="pointer-events-none absolute inset-0 overflow-visible"
            aria-hidden="true"
          >
            {layout.edges.map((edge) => {
              const style = LINK_STATUS_STYLES[edge.link.status];
              const isSelected = edge.link.id === selectedLinkId;

              return (
                <g key={edge.link.id}>
                  {isSelected ? (
                    <path
                      d={edge.path}
                      fill="none"
                      className="stroke-accent/20"
                      strokeWidth={style.strokeWidth + 8}
                      strokeLinecap="round"
                    />
                  ) : null}

                  <path
                    d={edge.path}
                    fill="none"
                    className={style.strokeClass}
                    strokeWidth={isSelected ? style.strokeWidth + 1.5 : style.strokeWidth}
                    strokeDasharray={style.strokeDasharray}
                    strokeLinecap={style.strokeLinecap}
                  />

                  {/* Invisible >= 24px wide clickable corridor over the curve */}
                  <path
                    d={edge.path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={24}
                    className="pointer-events-auto cursor-pointer"
                    onClick={() => onSelectLink(edge.link.id)}
                  />
                </g>
              );
            })}
          </svg>

          {/* HTML node cards */}
          {layout.nodes.map((item) => {
            const direction = DIRECTION_DISPLAY[item.node.direction];
            const kindBadge =
              item.node.kind === "event"
                ? "Event"
                : item.node.kind === "impact"
                  ? "Your cost"
                  : null;

            return (
              <div
                key={item.node.id}
                data-node-id={item.node.id}
                data-node-kind={item.node.kind}
                title={item.node.label}
                style={{
                  left: `${item.x}px`,
                  top: `${item.y}px`,
                  width: `${item.width}px`,
                  height: `${item.height}px`,
                }}
                className={[
                  "ripple-node-enter absolute flex flex-col justify-between rounded-lg px-2.5 py-2",
                  nodeClasses(item.node.kind),
                ].join(" ")}
              >
                <div className="flex flex-col gap-1">
                  {kindBadge ? (
                    <span
                      className={[
                        "text-[14px] font-medium leading-4",
                        item.node.kind === "event" ? "text-accent" : "text-quiet",
                      ].join(" ")}
                    >
                      {kindBadge}
                    </span>
                  ) : null}
                  <p className="line-clamp-3 break-words text-[14px] font-semibold leading-5 text-ink">
                    {item.node.label}
                  </p>
                </div>

                <p className="flex items-center gap-1 text-[14px] font-medium leading-5 text-quiet">
                  <span aria-hidden="true">{direction.arrow}</span>
                  <span>{direction.word}</span>
                </p>
              </div>
            );
          })}

          {/* Label buttons ordered by column, then row for sensible Tab order */}
          {layout.edges.map((edge) => {
            const style = LINK_STATUS_STYLES[edge.link.status];
            const isSelected = edge.link.id === selectedLinkId;

            return (
              <button
                key={edge.link.id}
                type="button"
                data-link-id={edge.link.id}
                data-status={edge.link.status}
                aria-pressed={isSelected}
                aria-label={describeLinkForScreenReader(
                  edge.from.node.label,
                  edge.to.node.label,
                  edge.link,
                  style,
                )}
                onClick={() => onSelectLink(edge.link.id)}
                style={{
                  left: `${edge.labelX}px`,
                  top: `${edge.labelY}px`,
                  transform: "translate(-50%, -50%)",
                }}
                className={[
                  "absolute inline-flex min-h-[26px] cursor-pointer items-center rounded-lg border px-2 py-0.5 text-[14px] font-medium leading-5 whitespace-nowrap transition-colors",
                  style.textClass,
                  isSelected
                    ? "z-20 border-accent bg-card shadow-sm ring-2 ring-accent"
                    : edge.labelAbove
                      ? "z-10 border-transparent bg-card/95 hover:border-accent"
                      : "z-10 border-line bg-card shadow-xs hover:border-accent",
                ].join(" ")}
              >
                {style.mapLabel}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[14px] leading-5 text-quiet">{hint}</p>
    </div>
  );
}
