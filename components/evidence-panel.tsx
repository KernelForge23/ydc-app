"use client";

import { useId, useMemo } from "react";
import { LINK_STATUS_STYLES, StatusLabel } from "@/components/status-label";
import type { Evidence, RippleLink, ScoreParts, Source } from "@/lib/ripple/types";

export interface EvidencePanelProps {
  link: RippleLink | null;
  fromLabel?: string;
  toLabel?: string;
  sources: readonly Source[];
  /** ISO timestamp for recency day calculations (`run.startedAt`). */
  runStartedAt?: string | null;
  /** Only show "We found no recent evidence against this." after the run finishes. */
  isDone: boolean;
  /** Optional footer slot (used by AskLink in Phase B10). */
  footerSlot?: React.ReactNode;
  /** Inline mode when opened inside a phone LinkList card (drops outer card box & duplicate title). */
  embedded?: boolean;
  /** Set false for non-primary responsive copy so screen readers don't announce twice. */
  announceChanges?: boolean;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Formats YYYY-MM-DD as "11 Dec 2026" using string parts directly.
 * Avoids `new Date(...)` so time zones can never shift the calendar day.
 */
export function formatIsoDate(isoDate: string | null): string {
  if (!isoDate) return "Date not given";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return "Date not given";

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return "Date not given";
  }

  return `${day} ${MONTH_SHORT[month - 1]} ${year}`;
}

/** Accepts only ordinary http/https web links for anchor hrefs. */
export function getSafeWebUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

function parseUtcDayMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

function daysBetweenCalendarDates(
  publishedAt: string,
  referenceIso: string,
): number | null {
  const refDatePart = referenceIso.slice(0, 10);
  const pubMs = parseUtcDayMs(publishedAt);
  const refMs = parseUtcDayMs(refDatePart);
  if (pubMs === null || refMs === null) return null;
  return Math.max(0, Math.round((refMs - pubMs) / 86_400_000));
}

function describeSourceTier(points: number): string {
  if (points >= 35) return "Best source: official notice or filing";
  if (points >= 25) return "Best source: established news";
  if (points >= 15) return "Best source: trade site";
  return "Best source: other site";
}

function describeRecency(
  points: number,
  supportingSources: readonly Source[],
  runStartedAt?: string | null,
): string {
  if (runStartedAt) {
    let newestDays: number | null = null;
    for (const src of supportingSources) {
      if (!src.publishedAt) continue;
      const days = daysBetweenCalendarDates(src.publishedAt, runStartedAt);
      if (days !== null && (newestDays === null || days < newestDays)) {
        newestDays = days;
      }
    }
    if (newestDays !== null) {
      const unit = newestDays === 1 ? "day" : "days";
      return `Newest source: ${newestDays} ${unit} old`;
    }
  }

  if (points >= 25) return "Newest source: within 30 days";
  if (points >= 15) return "Newest source: within 90 days";
  if (points >= 5) return "Newest source: within a year";
  return "Newest source: older or date not given";
}

function describeIndependence(
  points: number,
  supportingSources: readonly Source[],
): string {
  const originCount = new Set(supportingSources.map((src) => src.originId)).size;
  if (originCount === 1) return "Independent sources: 1";
  if (originCount > 1) return `Independent sources: ${originCount}`;
  if (points >= 25) return "Independent sources: 3 or more";
  if (points >= 18) return "Independent sources: 2";
  return "Independent sources: 1";
}

function describeDirectness(points: number): string {
  if (points >= 15) {
    return "Directness: a quote states the link directly";
  }
  return "Directness: quotes only imply the link";
}

interface ScoreRow {
  label: string;
  points: number;
  max: number;
}

function buildScoreRows(
  parts: ScoreParts,
  supportingSources: readonly Source[],
  runStartedAt?: string | null,
): ScoreRow[] {
  return [
    { label: describeSourceTier(parts.source), points: parts.source, max: 35 },
    {
      label: describeRecency(parts.recency, supportingSources, runStartedAt),
      points: parts.recency,
      max: 25,
    },
    {
      label: describeIndependence(parts.independence, supportingSources),
      points: parts.independence,
      max: 25,
    },
    {
      label: describeDirectness(parts.directness),
      points: parts.directness,
      max: 15,
    },
  ];
}

function EvidenceCard({
  item,
  source,
  stance,
}: {
  item: Evidence;
  source: Source | undefined;
  stance: "supports" | "contradicts";
}) {
  const safeUrl = source ? getSafeWebUrl(source.url) : null;
  const borderClass =
    stance === "supports" ? "border-l-supported" : "border-l-caution";

  return (
    <article
      className={`min-w-0 rounded-lg border border-line border-l-4 ${borderClass} bg-page p-4`}
    >
      <blockquote className="break-words text-[16px] leading-6 text-ink">
        “{item.quote}”
      </blockquote>

      {item.directness === "implies" ? (
        <p className="mt-2 text-[14px] leading-5 text-quiet">
          The source suggests this but does not say it directly.
        </p>
      ) : null}

      <div className="mt-2 flex min-w-0 flex-col gap-1 border-t border-line pt-2 text-[14px] leading-5">
        {source ? (
          <>
            <p className="break-words text-quiet">
              <span className="font-semibold text-ink">
                {source.publisher || "Unknown publisher"}
              </span>{" "}
              · {formatIsoDate(source.publishedAt)}
            </p>
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="break-words font-medium text-accent underline underline-offset-2 hover:opacity-85"
              >
                {source.title || safeUrl}
              </a>
            ) : (
              <p className="break-words text-ink">
                {source.title || "Source link unavailable"}
              </p>
            )}
          </>
        ) : (
          <p className="text-quiet">Source details unavailable.</p>
        )}
      </div>
    </article>
  );
}

export function EvidencePanel({
  link,
  fromLabel,
  toLabel,
  sources,
  runStartedAt,
  isDone,
  footerSlot,
  embedded = false,
  announceChanges = true,
}: EvidencePanelProps) {
  const reactId = useId();
  const forHeadingId = `${reactId}-for`;
  const againstHeadingId = `${reactId}-against`;

  const sourceById = useMemo(() => {
    const map = new Map<string, Source>();
    for (const source of sources) {
      map.set(source.id, source);
    }
    return map;
  }, [sources]);

  if (!link) {
    return (
      <aside
        aria-label="Evidence panel"
        className="min-w-0 rounded-lg border border-line bg-card p-6"
      >
        <p className="text-[16px] leading-6 text-quiet">
          Select any link to see its evidence.
        </p>
      </aside>
    );
  }

  const supporting = link.evidence.filter((item) => item.stance === "supports");
  const contradicting = link.evidence.filter(
    (item) => item.stance === "contradicts",
  );

  const supportingSources = supporting
    .map((item) => sourceById.get(item.sourceId))
    .filter((src): src is Source => Boolean(src));

  const showScore =
    link.score !== null &&
    link.status !== "checking" &&
    link.status !== "unproven";

  const showEvidenceSections =
    supporting.length > 0 ||
    contradicting.length > 0 ||
    (link.status !== "checking" && link.status !== "unproven");

  const heading =
    fromLabel && toLabel ? `${fromLabel} → ${toLabel}` : "Selected link";

  const style = LINK_STATUS_STYLES[link.status];
  const liveSummary = showScore
    ? `${heading}. ${style.label}, ${link.score} of 100.`
    : `${heading}. ${style.label}.`;

  const scoreRows =
    showScore && link.scoreParts
      ? buildScoreRows(link.scoreParts, supportingSources, runStartedAt)
      : [];
  const scoreSum = scoreRows.reduce((sum, row) => sum + row.points, 0);

  return (
    <aside
      aria-label="Evidence panel"
      className={
        embedded
          ? "flex min-w-0 flex-col gap-4 p-4"
          : "flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-card p-6"
      }
    >
      {/* Politely announce label/score changes while preserving focus in place */}
      {announceChanges ? (
        <p className="sr-only" aria-live="polite">
          {liveSummary}
        </p>
      ) : null}

      {/* 1. Heading, status label, and score (skipped when embedded under LinkList header) */}
      {!embedded ? (
        <>
          <div className="flex flex-col gap-2 border-b border-line pb-4">
            <h2 className="break-words text-[18px] font-semibold leading-7 text-ink">
              {heading}
            </h2>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusLabel status={link.status} />
              {showScore ? (
                <span className="text-[14px] font-semibold leading-5 text-ink">
                  {link.score} / 100
                </span>
              ) : null}
            </div>

            {link.status === "disputed" && showScore ? (
              <p className="rounded-lg border border-caution/40 bg-page px-4 py-2 text-[14px] leading-5 text-quiet">
                {link.score} counts only the supporting evidence. A recent source
                disagrees.
              </p>
            ) : null}
          </div>

          {/* 2. The claim */}
          <p className="break-words text-[16px] leading-6 text-ink">{link.claim}</p>
        </>
      ) : link.status === "disputed" && showScore ? (
        <p className="rounded-lg border border-caution/40 bg-page px-4 py-2 text-[14px] leading-5 text-quiet">
          {link.score} counts only the supporting evidence. A recent source
          disagrees.
        </p>
      ) : null}

      {/* Status-specific guidance */}
      {link.status === "checking" ? (
        <p className="rounded-lg border border-line bg-page p-4 text-[14px] leading-5 text-quiet">
          We&apos;re looking for evidence for this link.
        </p>
      ) : null}

      {link.status === "unproven" ? (
        <p className="rounded-lg border border-line bg-page p-4 text-[14px] leading-5 text-quiet">
          We found no source for this. Treat it as a possibility, not a fact.
        </p>
      ) : null}

      {/* 3. For, then Against */}
      {showEvidenceSections ? (
        <div className="flex flex-col gap-4">
          {supporting.length > 0 ? (
            <section aria-labelledby={forHeadingId} className="flex flex-col gap-2">
              <h3
                id={forHeadingId}
                className="text-[14px] font-semibold leading-5 text-supported"
              >
                For ({supporting.length})
              </h3>
              <div className="flex flex-col gap-2">
                {supporting.map((item, idx) => (
                  <EvidenceCard
                    key={`${item.sourceId}-for-${idx}`}
                    item={item}
                    source={sourceById.get(item.sourceId)}
                    stance="supports"
                  />
                ))}
              </div>
            </section>
          ) : null}

          {contradicting.length > 0 ||
          (isDone && link.status !== "checking" && link.status !== "unproven") ? (
            <section
              aria-labelledby={againstHeadingId}
              className="flex flex-col gap-2"
            >
              <h3
                id={againstHeadingId}
                className="text-[14px] font-semibold leading-5 text-caution"
              >
                Against
                {contradicting.length > 0 ? ` (${contradicting.length})` : ""}
              </h3>

              {contradicting.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {contradicting.map((item, idx) => (
                    <EvidenceCard
                      key={`${item.sourceId}-against-${idx}`}
                      item={item}
                      source={sourceById.get(item.sourceId)}
                      stance="contradicts"
                    />
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-line bg-page p-4 text-[14px] leading-5 text-quiet">
                  We found no recent evidence against this.
                </p>
              )}
            </section>
          ) : null}
        </div>
      ) : null}

      {/* 4. Why this score? (closed by default) */}
      {showScore && scoreRows.length > 0 ? (
        <details className="rounded-lg border border-line bg-page px-4 py-2">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] font-semibold leading-5 text-ink min-[900px]:min-h-[32px]">
            Why this score?
          </summary>

          <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-[14px] leading-5">
            {scoreRows.map((row) => (
              <li
                key={row.label}
                className="flex items-start justify-between gap-4"
              >
                <span className="min-w-0 break-words text-quiet">
                  {row.label}
                </span>
                <span className="shrink-0 font-semibold text-ink">
                  {row.points} of {row.max}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center justify-between border-t border-line pt-2 text-[14px] font-semibold leading-5 text-ink">
            <span>Total</span>
            <span>{scoreSum} / 100</span>
          </div>
        </details>
      ) : null}

      {footerSlot ? (
        <div className="border-t border-line pt-4">{footerSlot}</div>
      ) : null}
    </aside>
  );
}
