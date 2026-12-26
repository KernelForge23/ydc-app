"use client";

import { useId, useMemo } from "react";
import { LINK_STATUS_STYLES, statusWord } from "@/components/status-label";
import {
  BIG_STATION_RADIUS,
  DEFAULT_MAP_WIDTH,
  STATION_RADIUS,
  computeMapLayout,
  findProvenRoutes,
  type PositionedEdge,
  type PositionedNode,
} from "@/lib/client/map-layout";
import { useSeen } from "@/lib/client/use-seen";
import { useWidth } from "@/lib/client/use-width";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";

export interface RippleMapProps {
  nodes: readonly RippleNode[];
  links: readonly RippleLink[];
  selectedLinkId: string | null;
  onSelectLink: (linkId: string) => void;
  /** Once a run is complete, a train runs along the links that have evidence. */
  isComplete?: boolean;
  /** The run ended early, so nothing is being checked any more. */
  isStopped?: boolean;
  /** A finished map is drawn from left to right. A live one is drawn as results arrive. */
  drawInOrder?: boolean;
}

export const DIRECTION_DISPLAY: Record<RippleNode["direction"], { arrow: string; word: string }> = {
  up: { arrow: "↑", word: "up" },
  down: { arrow: "↓", word: "down" },
  unclear: { arrow: "—", word: "unclear" },
};

function describeLink({ link, from, to }: PositionedEdge, isStopped: boolean): string {
  const score = hasScore(link) ? `, score ${link.score}` : "";
  return `${from.node.label} to ${to.node.label}. ${statusWord(link.status, isStopped)}${score}. Open evidence.`;
}

const hasScore = ({ score, status }: RippleLink) =>
  score !== null && status !== "checking" && status !== "unproven";

const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as React.CSSProperties;

export function RippleMap({
  nodes,
  links,
  selectedLinkId,
  onSelectLink,
  isComplete = false,
  isStopped = false,
  drawInOrder = false,
}: RippleMapProps) {
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>(DEFAULT_MAP_WIDTH);
  const [mapRef, isSeen] = useSeen<HTMLDivElement>();
  const maskId = useId();
  const layout = useMemo(
    () => computeMapLayout(nodes, links, frameWidth),
    [nodes, links, frameWidth],
  );
  const trains = useMemo(() => (isComplete ? findProvenRoutes(layout) : []), [isComplete, layout]);
  const wait = (column: number) => (drawInOrder ? column * 420 : 0);
  const selected = layout.edges.find(({ link }) => link.id === selectedLinkId);

  return (
    <div ref={mapRef} className={isSeen ? undefined : "is-waiting"}>
      <div ref={frameRef} className="w-full overflow-x-auto">
        {nodes.length === 0 ? (
          <WaitingRoute />
        ) : (
          <div
            role="group"
            aria-label="Cause and effect map"
            className="relative mx-auto"
            style={{ width: `${layout.width}px`, height: `${layout.height}px` }}
          >
            <svg
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-visible"
            >
              {selected ? (
                <path
                  d={selected.path}
                  strokeWidth={25}
                  strokeLinecap="round"
                  className="stroke-signal"
                />
              ) : null}

              {layout.edges.map((edge) => {
                const { status } = edge.link;
                const style = LINK_STATUS_STYLES[status];
                const id = `${maskId}-${edge.order}`;
                return (
                  <g key={edge.link.id}>
                    {status === "unproven" ? null : (
                      <path d={edge.path} strokeWidth={9} className="stroke-line" />
                    )}
                    {status === "checking" ? (
                      <path
                        d={edge.path}
                        strokeWidth={style.route.width}
                        className={isStopped ? "stroke-field/50" : "route-searching stroke-field"}
                      />
                    ) : (
                      // A new key for each label, so the line is drawn again when it changes.
                      <g key={status}>
                        <mask
                          id={id}
                          maskUnits="userSpaceOnUse"
                          x={0}
                          y={0}
                          width={layout.width}
                          height={layout.height}
                        >
                          <path
                            d={edge.path}
                            pathLength={1}
                            stroke="white"
                            strokeWidth={22}
                            className="route-reveal"
                            style={delay(wait(edge.from.column))}
                          />
                        </mask>
                        <path
                          d={edge.path}
                          mask={`url(#${id})`}
                          strokeWidth={style.route.width}
                          strokeDasharray={style.route.dash}
                          strokeLinecap={style.strokeLinecap}
                          className={style.strokeClass}
                        />
                      </g>
                    )}
                    {/* An invisible, wide path that is easy to hit. */}
                    <path
                      d={edge.path}
                      stroke="transparent"
                      strokeWidth={24}
                      className="pointer-events-auto cursor-pointer"
                      onClick={() => onSelectLink(edge.link.id)}
                    />
                  </g>
                );
              })}

              {layout.nodes.map((item) => (
                <Station key={item.node.id} item={item} />
              ))}

              {trains.map((path, index) => (
                <g
                  key={path}
                  className="train"
                  style={{
                    offsetPath: `path("${path}")`,
                    ...delay(wait(layout.nodes.at(-1)!.column) + 700 + index * 500),
                  }}
                >
                  <rect x={-19} y={-8} width={38} height={16} rx={7} className="fill-ink" />
                  <path d="M-12-2h7M-2-2h7M8-2h5" strokeWidth={5} className="stroke-signal" />
                </g>
              ))}
            </svg>

            {layout.nodes.map((item) => (
              <StationName key={item.node.id} item={item} delayMs={wait(item.column)} />
            ))}

            {layout.edges.map((edge) => {
              const { link } = edge;
              const style = LINK_STATUS_STYLES[link.status];
              const isSelected = link.id === selectedLinkId;
              return (
                <button
                  key={link.id}
                  type="button"
                  data-link-id={link.id}
                  data-status={link.status}
                  aria-pressed={isSelected}
                  aria-label={describeLink(edge, isStopped)}
                  onClick={() => onSelectLink(link.id)}
                  style={{ left: `${edge.labelX}px`, top: `${edge.labelY}px` }}
                  className={[
                    "absolute inline-flex h-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-1.5 rounded-lg border-2 px-2.5 pt-0.5 text-[15px] font-bold leading-none whitespace-nowrap transition-colors",
                    isSelected
                      ? "z-20 border-ink bg-signal text-ink"
                      : `z-10 border-line bg-card hover:border-accent hover:bg-sky ${style.textClass}`,
                  ].join(" ")}
                >
                  {statusWord(link.status, isStopped, true)}
                  {hasScore(link) ? <span className="tabular-nums">{link.score}</span> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/** Before there is a map: a line that is still being laid. */
function WaitingRoute() {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center gap-6 text-quiet">
      <svg aria-hidden="true" viewBox="0 0 560 60" fill="none" className="w-full max-w-[560px]">
        <path d="M30 30H530" strokeWidth={9} className="stroke-line" />
        <path d="M30 30H530" strokeWidth={5} className="route-searching stroke-field" />
        <circle cx={30} cy={30} r={17} strokeWidth={5} className="fill-signal stroke-ink" />
        {[197, 363, 530].map((x) => (
          <circle key={x} cx={x} cy={30} r={13} strokeWidth={5} className="fill-card stroke-line" />
        ))}
      </svg>
      <p>Working out what could be affected…</p>
    </div>
  );
}

/** A circle for a stop, a yellow one for the event and a blue square for the user's own costs. */
function Station({ item: { node, x, y, tracks } }: { item: PositionedNode }) {
  const isEvent = node.kind === "event";
  const isYours = node.kind === "impact";
  const half = isEvent || isYours ? BIG_STATION_RADIUS : STATION_RADIUS;
  const reach = half + ((tracks - 1) * 12) / 2;
  return (
    <g>
      <rect
        x={x - half}
        y={y - reach}
        width={half * 2}
        height={reach * 2}
        rx={isYours ? 9 : half}
        strokeWidth={5}
        className={`stroke-ink ${isEvent ? "fill-signal" : isYours ? "fill-accent" : "fill-card"}`}
      />
      {isYours ? (
        // A shop front.
        <path
          d={`M${x - 8} ${y - 1}v8h16v-8M${x - 9} ${y - 7}h18l1.5 5h-21z`}
          strokeWidth={2.4}
          strokeLinejoin="round"
          className="stroke-card"
        />
      ) : null}
      {isEvent ? (
        <path
          d={`M${x} ${y - 8}v9M${x} ${y + 7}v.1`}
          strokeWidth={4.5}
          strokeLinecap="round"
          className="stroke-ink"
        />
      ) : null}
    </g>
  );
}

function StationName({ item, delayMs }: { item: PositionedNode; delayMs: number }) {
  const { node, x, nameTop, nameWidth } = item;
  const direction = DIRECTION_DISPLAY[node.direction];
  return (
    <div
      data-node-id={node.id}
      data-node-kind={node.kind}
      title={node.label}
      style={{
        left: `${x - nameWidth / 2}px`,
        top: `${nameTop}px`,
        width: `${nameWidth}px`,
        ...delay(delayMs),
      }}
      className="station-arrive absolute flex flex-col items-center text-center leading-5"
    >
      {node.kind === "effect" ? null : (
        <span
          className={`text-[15px] font-bold ${node.kind === "event" ? "text-quiet" : "text-accent"}`}
        >
          {node.kind === "event" ? "Event" : "Your cost"}
        </span>
      )}
      <p className="line-clamp-3 w-full break-words text-[16px] font-bold leading-5 text-ink">
        {node.label}
      </p>
      {/* An event happens. It does not go up or down. */}
      {node.kind === "event" ? null : (
        <p className="flex items-center gap-1 text-[15px] text-quiet">
          <span aria-hidden="true">{direction.arrow}</span>
          <span>{direction.word}</span>
        </p>
      )}
    </div>
  );
}
