import type { LinkStatus } from "@/lib/ripple/types";

export interface LinkStatusStyle {
  status: LinkStatus;
  /** Default label used in lists, badges, and the evidence panel. */
  label: string;
  /** Short label used on map edges where horizontal room is tighter. */
  mapLabel: string;
  /** Tailwind text colour utility token (no raw hex). */
  textClass: string;
  /** Tailwind SVG stroke colour utility token (no raw hex). */
  strokeClass: string;
  /** SVG line width in px: thin (2) or thick (4). */
  strokeWidth: 2 | 4;
  /** SVG dash pattern: solid, dashed, or dotted. */
  pattern: "solid" | "dashed" | "dotted";
  strokeDasharray?: string;
  strokeLinecap: "round" | "butt";
  /** Plain-text description of the line style for non-colour clarity. */
  lineDescription: string;
}

/** Single shared definition of status wording, colour, and line style. */
export const LINK_STATUS_ORDER: readonly LinkStatus[] = [
  "checking",
  "supported",
  "limited",
  "disputed",
  "unproven",
];

export const LINK_STATUS_STYLES: Record<LinkStatus, LinkStatusStyle> = {
  checking: {
    status: "checking",
    label: "Checking",
    mapLabel: "Checking",
    textClass: "text-muted",
    strokeClass: "stroke-muted",
    strokeWidth: 2,
    pattern: "solid",
    strokeLinecap: "butt",
    lineDescription: "Thin solid line",
  },
  supported: {
    status: "supported",
    label: "Supported",
    mapLabel: "Supported",
    textClass: "text-supported",
    strokeClass: "stroke-supported",
    strokeWidth: 4,
    pattern: "solid",
    strokeLinecap: "butt",
    lineDescription: "Thick solid line",
  },
  limited: {
    status: "limited",
    label: "Limited evidence",
    mapLabel: "Limited",
    textClass: "text-caution",
    strokeClass: "stroke-caution",
    strokeWidth: 4,
    pattern: "solid",
    strokeLinecap: "butt",
    lineDescription: "Thick solid line",
  },
  disputed: {
    status: "disputed",
    label: "Disputed",
    mapLabel: "Disputed",
    textClass: "text-caution",
    strokeClass: "stroke-caution",
    strokeWidth: 4,
    pattern: "dashed",
    strokeDasharray: "8 4",
    strokeLinecap: "butt",
    lineDescription: "Thick dashed line",
  },
  unproven: {
    status: "unproven",
    label: "Unproven",
    mapLabel: "Unproven",
    textClass: "text-muted",
    strokeClass: "stroke-muted",
    strokeWidth: 2,
    pattern: "dotted",
    strokeDasharray: "1 5",
    strokeLinecap: "round",
    lineDescription: "Thin dotted line",
  },
};

export interface StatusLabelProps {
  status: LinkStatus;
  /** Use shorter wording suited to map edges (e.g. "Limited"). */
  compact?: boolean;
  className?: string;
}

export function StatusLabel({
  status,
  compact = false,
  className,
}: StatusLabelProps) {
  const style = LINK_STATUS_STYLES[status];
  const text = compact ? style.mapLabel : style.label;

  return (
    <span
      data-status={status}
      data-pattern={style.pattern}
      data-weight={style.strokeWidth === 4 ? "thick" : "thin"}
      className={[
        "inline-flex items-center gap-2 text-[14px] font-medium leading-5 whitespace-nowrap",
        style.textClass,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <svg
        aria-hidden="true"
        width="32"
        height="8"
        viewBox="0 0 32 8"
        fill="none"
        className="shrink-0 overflow-visible"
      >
        <line
          x1="2"
          y1="4"
          x2="30"
          y2="4"
          className={style.strokeClass}
          strokeWidth={style.strokeWidth}
          strokeDasharray={style.strokeDasharray}
          strokeLinecap={style.strokeLinecap}
        />
      </svg>
      <span>{text}</span>
    </span>
  );
}
