"use client";

import { useState } from "react";
import { ActionList } from "@/components/action-list";
import { NoticeList } from "@/components/notice-list";
import { ReportList } from "@/components/report-list";
import { FAILURE_MESSAGES, RunStatus } from "@/components/run-status";
import { bakerySample } from "@/data/bakery-sample";
import type { RunPhase } from "@/lib/client/use-ripple-run";
import type { Notice, RippleRun } from "@/lib/ripple/types";

type ExampleId =
  | "finding"
  | "checking"
  | "opposing"
  | "done"
  | "done_zero"
  | "cancelled"
  | "fail_empty"
  | "fail_partial"
  | "too_little"
  | "offline"
  | "not_configured"
  | "six_notices";

const SIX_NOTICES: Notice[] = Array.from({ length: 6 }, (_, i) => ({
  id: `dev-notice-${i + 1}`,
  message: `Example note ${i + 1}: placeholder notice showing how many notes stay compact.`,
}));

const EXAMPLES: {
  id: ExampleId;
  label: string;
  phase: RunPhase;
  run: RippleRun | null;
  error: string | null;
}[] = [
  {
    id: "finding",
    label: "Finding reports",
    phase: "running",
    run: null,
    error: null,
  },
  {
    id: "checking",
    label: "Checking links",
    phase: "running",
    run: {
      ...bakerySample,
      actions: [],
      links: bakerySample.links.map((l, i) =>
        i >= 2 ? { ...l, status: "checking", score: null, scoreParts: null, evidence: [] } : l,
      ),
    },
    error: null,
  },
  {
    id: "opposing",
    label: "Looking for opposing evidence",
    phase: "running",
    run: { ...bakerySample, actions: [] },
    error: null,
  },
  {
    id: "done",
    label: "Done (3 of 4 sourced)",
    phase: "done",
    run: bakerySample,
    error: null,
  },
  {
    id: "done_zero",
    label: "Done (all unproven, no actions)",
    phase: "done",
    run: {
      ...bakerySample,
      actions: [],
      links: bakerySample.links.map((l) => ({
        ...l,
        status: "unproven",
        score: null,
        scoreParts: null,
        evidence: [],
      })),
    },
    error: null,
  },
  {
    id: "cancelled",
    label: "Stopped by user",
    phase: "cancelled",
    run: { ...bakerySample, actions: [] },
    error: null,
  },
  {
    id: "fail_empty",
    label: "Failed before anything arrived",
    phase: "failed",
    run: null,
    error: "Upstream search timed out.",
  },
  {
    id: "fail_partial",
    label: "Failed half-way",
    phase: "failed",
    run: {
      ...bakerySample,
      links: bakerySample.links.slice(0, 2),
      actions: [],
    },
    error: "Connection dropped after two links.",
  },
  {
    id: "too_little",
    label: "Too little news",
    phase: "failed",
    run: null,
    error: "Too little recent news found.",
  },
  {
    id: "offline",
    label: "No internet",
    phase: "failed",
    run: null,
    error: "Failed to fetch",
  },
  {
    id: "not_configured",
    label: "Not set up (503)",
    phase: "refused",
    run: null,
    error: "Live runs aren't set up yet. You can open the saved example.",
  },
  {
    id: "six_notices",
    label: "6 notices collapsed",
    phase: "done",
    run: { ...bakerySample, notices: SIX_NOTICES },
    error: null,
  },
];

export function DevStatesPreview() {
  const [activeId, setActiveId] = useState<ExampleId>("fail_partial");
  const [lastClickNote, setLastClickNote] = useState<string | null>(null);
  const current = EXAMPLES.find((item) => item.id === activeId) ?? EXAMPLES[0];

  return (
    <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
      <h2 className="text-[18px] font-semibold leading-7 text-ink">
        Waiting, notice, and failure states
      </h2>
      <p className="mt-2 text-[14px] leading-5 text-quiet">
        Click any example below to preview its exact message and recovery
        controls.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveId(item.id);
              setLastClickNote(null);
            }}
            aria-pressed={item.id === activeId}
            className={[
              "min-h-[36px] cursor-pointer rounded-lg border px-3 py-1 text-[14px] font-medium leading-5",
              item.id === activeId
                ? "border-accent bg-accent text-card"
                : "border-line bg-card text-ink hover:border-accent",
            ].join(" ")}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-lg border border-line bg-page p-6">
        {current.id === "too_little" ? (
          <p
            role="alert"
            className="rounded-lg border border-caution bg-card p-4 text-[14px] font-medium leading-5 text-caution"
          >
            {FAILURE_MESSAGES.too_little_news} (Form keeps the user&apos;s
            answers.)
          </p>
        ) : (
          <RunStatus
            phase={current.phase}
            run={current.run}
            error={current.error}
            onStop={() => setLastClickNote("Clicked Stop")}
            onRetry={() => setLastClickNote("Clicked Try again / Start again")}
            onOpenSaved={() =>
              setLastClickNote("Clicked Open the saved example (wired in B8)")
            }
          />
        )}

        {current.run?.summary ? (
          <ReportList
            summary={current.run.summary}
            summarySourceIds={current.run.summarySourceIds}
            sources={current.run.sources}
          />
        ) : null}

        {current.run && current.run.notices.length > 0 ? (
          <NoticeList notices={current.run.notices} />
        ) : null}

        {(current.run && current.run.actions.length > 0) ||
        current.phase === "done" ||
        current.phase === "cancelled" ? (
          <ActionList
            actions={current.run?.actions ?? []}
            links={current.run?.links ?? []}
            nodes={current.run?.nodes ?? []}
            isDone={current.phase === "done"}
            isCancelled={current.phase === "cancelled"}
            onSelectLink={(id) =>
              setLastClickNote(`Selected link from action: ${id}`)
            }
          />
        ) : null}

        {lastClickNote ? (
          <p className="text-[14px] font-medium text-accent">{lastClickNote}</p>
        ) : null}
      </div>
    </section>
  );
}
