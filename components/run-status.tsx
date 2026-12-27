"use client";

import { AlertIcon, CheckIcon, StopIcon } from "@/components/icons";
import type { RunPhase } from "@/lib/client/use-ripple-run";
import type { RippleRun } from "@/lib/ripple/types";

export type FailureKind = "too_little_news" | "offline" | "failed";

/** Maps an error message to its plain user-facing failure kind. */
export function classifyRunFailure(error: string | null): FailureKind {
  if (!error) return "failed";
  if (/too little recent news|not enough recent news|too few reports/i.test(error)) {
    return "too_little_news";
  }
  if (
    /failed to fetch|networkerror|network error|can't reach ripple|offline|load failed/i.test(
      error,
    )
  ) {
    return "offline";
  }
  return "failed";
}

export const FAILURE_MESSAGES: Record<FailureKind, string> = {
  too_little_news:
    "We found too little recent news on this. Try naming the place or product.",
  offline: "We can't reach Ripple. Check your connection and try again.",
  failed: "This run didn't finish.",
};

/**
 * Pure status-line calculator derived from run phase and what has arrived so far.
 */
export function deriveRunStatus(phase: RunPhase, run: RippleRun | null): string {
  if (phase === "idle") return "";
  if (phase === "cancelled") return "Stopped. This map is not complete.";
  if (phase === "failed") return "This run didn't finish.";
  if (phase === "refused") return "Could not start this run.";

  if (phase === "done") {
    const links = run?.links ?? [];
    const total = links.length;
    const sourced = links.filter(
      (link) => link.status !== "checking" && link.status !== "unproven",
    ).length;
    return `Done. ${sourced} of ${total} links have a source.`;
  }

  // Running
  if (!run || (!run.summary && run.nodes.length === 0)) {
    return "Finding recent reports…";
  }
  if (run.nodes.length === 0) {
    return "Working out what could be affected…";
  }
  if (run.actions.length > 0) {
    return "Finishing up…";
  }

  const totalLinks = run.links.length;
  if (totalLinks === 0) {
    return "Working out what could be affected…";
  }

  const checkingCount = run.links.filter(
    (link) => link.status === "checking",
  ).length;
  if (checkingCount > 0) {
    const labelledCount = totalLinks - checkingCount;
    const current = Math.min(totalLinks, labelledCount + 1);
    return `Checking ${current} of ${totalLinks} links`;
  }

  return "Looking for opposing evidence…";
}

export interface RunStatusProps {
  phase: RunPhase;
  run: RippleRun | null;
  error: string | null;
  onStop?: () => void;
  onRetry?: () => void;
  /** Optional saved example action (wired to data/bakery-run.json in Phase B8). */
  onOpenSaved?: () => void;
}

export function deriveMajorStatusAnnouncement(
  phase: RunPhase,
  run: RippleRun | null,
): string {
  const full = deriveRunStatus(phase, run);
  // Announce major steps only (avoid spamming screen readers for every single link).
  if (/^Checking \d+ of \d+ links$/.test(full)) {
    return "Checking links…";
  }
  return full;
}

export function RunStatus({
  phase,
  run,
  error,
  onStop,
  onRetry,
  onOpenSaved,
}: RunStatusProps) {
  const statusText = deriveRunStatus(phase, run);
  const majorAnnouncement = deriveMajorStatusAnnouncement(phase, run);
  const isFailure = phase === "failed" || phase === "refused";
  const failureKind = isFailure ? classifyRunFailure(error) : null;

  const showReason =
    failureKind === "failed" &&
    error !== null &&
    error.trim().length > 0 &&
    error.trim() !== FAILURE_MESSAGES.failed;

  if (!isFailure) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="sr-only" role="status" aria-live="polite">
          {majorAnnouncement}
        </p>
        <p className="flex items-center gap-3 text-[20px] font-extrabold leading-7 tracking-tight">
          {phase === "done" ? (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-supported text-card">
              <CheckIcon />
            </span>
          ) : phase === "cancelled" ? (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-caution text-card">
              <StopIcon className="h-4 w-4" />
            </span>
          ) : phase === "running" ? (
            <span aria-hidden="true" className="mx-2 h-4 w-4 shrink-0 rounded-full bg-signal pulse-ring" />
          ) : null}
          <span className="pt-0.5">{statusText}</span>
        </p>

        {phase === "running" && onStop ? (
          <button type="button" onClick={onStop} className="btn btn-line">
            Stop
          </button>
        ) : null}
        {phase !== "running" && onRetry ? (
          <button type="button" onClick={onRetry} className="btn btn-line">
            Start again
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div role="alert" className="flex flex-col gap-5 sm:flex-row sm:items-start">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-caution text-card">
        <AlertIcon className="h-6 w-6" />
      </span>
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-[22px] font-extrabold leading-8 tracking-tight">
            {FAILURE_MESSAGES[failureKind!]}
          </p>
          {showReason ? <p className="text-quiet">{error}</p> : null}
        </div>

        <div className="flex flex-wrap gap-3">
          {onRetry ? (
            <button type="button" onClick={onRetry} className="btn btn-go">
              Try again
            </button>
          ) : null}
          {onOpenSaved ? (
            <button type="button" onClick={onOpenSaved} className="btn btn-line">
              Open the saved example
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
