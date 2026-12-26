import type { Evidence, LinkStatus, RippleLink, ScoreParts, Source } from "./types";

const SOURCE_POINTS: Record<Source["tier"], number> = { official: 35, news: 25, trade: 15, other: 5 };
const RECENCY_POINTS = [[30, 25], [90, 15], [365, 5]] as const;
const INDEPENDENCE_POINTS = [0, 10, 18, 25];
const DISPUTED_WITHIN_DAYS = 365;
const SUPPORTED_FROM = 60;
const DAY = 24 * 60 * 60 * 1_000;

export type LinkScore = Pick<RippleLink, "score" | "scoreParts"> & {
  status: Exclude<LinkStatus, "checking">;
};

/**
 * Turns checked evidence into a score and a label. It uses no AI, network or clock,
 * so the same evidence always gives the same result.
 */
export function scoreLink(evidence: Evidence[], sources: Source[], startedAt: string): LinkScore {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const known = evidence.flatMap(({ sourceId, stance, directness }) => {
    const source = byId.get(sourceId);
    return source ? [{ source, stance, directness, age: ageInDays(source.publishedAt, startedAt) }] : [];
  });
  const supporting = known.filter(({ stance }) => stance === "supports");
  if (supporting.length === 0) return { status: "unproven", score: null, scoreParts: null };

  const origins = new Set(supporting.map(({ source }) => source.originId)).size;
  const scoreParts: ScoreParts = {
    source: Math.max(...supporting.map(({ source }) => SOURCE_POINTS[source.tier])),
    recency: Math.max(...supporting.map(({ age }) => recencyPoints(age))),
    independence: INDEPENDENCE_POINTS[Math.min(origins, 3)],
    directness: supporting.some(({ directness }) => directness === "states") ? 15 : 5,
  };
  const score =
    scoreParts.source + scoreParts.recency + scoreParts.independence + scoreParts.directness;

  // An opposing quote with no date is still shown, but we can't call it recent.
  const isDisputed = known.some(
    ({ stance, age }) => stance === "contradicts" && age !== null && age <= DISPUTED_WITHIN_DAYS,
  );
  const status = isDisputed ? "disputed" : score >= SUPPORTED_FROM ? "supported" : "limited";
  return { status, score, scoreParts };
}

const recencyPoints = (age: number | null): number =>
  age === null ? 0 : (RECENCY_POINTS.find(([days]) => age <= days)?.[1] ?? 0);

/** Whole days from the source's date to the day the run started, both in UTC. */
function ageInDays(publishedAt: string | null, startedAt: string): number | null {
  if (!publishedAt) return null;
  const age = (Date.parse(startedAt.slice(0, 10)) - Date.parse(publishedAt)) / DAY;
  return Number.isNaN(age) ? null : age;
}
