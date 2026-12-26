"use client";

import { useMemo, useRef, useState } from "react";
import { ActionList } from "@/components/action-list";
import { EventForm } from "@/components/event-form";
import { EvidencePanel } from "@/components/evidence-panel";
import { NoticeList } from "@/components/notice-list";
import { ReportList } from "@/components/report-list";
import { RippleMap } from "@/components/ripple-map";
import {
  FAILURE_MESSAGES,
  RunStatus,
  classifyRunFailure,
} from "@/components/run-status";
import {
  useRippleRun,
  type UseRippleRunOptions,
} from "@/lib/client/use-ripple-run";
import type { RippleRequest } from "@/lib/ripple/types";

export interface RippleAppProps {
  /** Optional overrides (used by tests; unused in normal app rendering). */
  runOptions?: UseRippleRunOptions;
  /** Optional handler for the saved example button (wired in Phase B8). */
  onOpenSaved?: () => void;
}

export function RippleApp({ runOptions, onOpenSaved }: RippleAppProps = {}) {
  const { phase, run, error, isPractice, start, cancel, reset } =
    useRippleRun(runOptions);
  const [lastRequest, setLastRequest] = useState<RippleRequest | null>(null);
  const [userSelectedLinkId, setUserSelectedLinkId] = useState<string | null>(
    null,
  );
  const [hasUserSelected, setHasUserSelected] = useState(false);
  const evidenceContainerRef = useRef<HTMLDivElement>(null);

  const isTooLittleNews =
    (phase === "failed" || phase === "refused") &&
    classifyRunFailure(error) === "too_little_news";
  const showForm = phase === "idle" || isTooLittleNews;

  function handleStart(request: RippleRequest) {
    setLastRequest(request);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    start(request);
  }

  function handleRetry() {
    if (!lastRequest) return;
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    start(lastRequest);
  }

  function handleNewEvent() {
    setLastRequest(null);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    reset();
  }

  function handleSelectLink(linkId: string, scrollToPanel = false) {
    setHasUserSelected(true);
    setUserSelectedLinkId(linkId);
    if (
      scrollToPanel &&
      typeof evidenceContainerRef.current?.scrollIntoView === "function"
    ) {
      evidenceContainerRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }

  // Auto-select the first scored link until the user explicitly picks one.
  const firstScoredLinkId = useMemo(() => {
    if (!run) return null;
    const found = run.links.find((link) => link.status !== "checking");
    return found?.id ?? null;
  }, [run]);

  const activeLinkId = hasUserSelected ? userSelectedLinkId : firstScoredLinkId;
  const activeLink = useMemo(() => {
    if (!run || !activeLinkId) return null;
    return run.links.find((link) => link.id === activeLinkId) ?? null;
  }, [run, activeLinkId]);

  const activeFromLabel = useMemo(() => {
    if (!run || !activeLink) return "";
    return run.nodes.find((node) => node.id === activeLink.from)?.label ?? "";
  }, [run, activeLink]);

  const activeToLabel = useMemo(() => {
    if (!run || !activeLink) return "";
    return run.nodes.find((node) => node.id === activeLink.to)?.label ?? "";
  }, [run, activeLink]);

  const showActionsSection =
    Boolean(run && run.actions.length > 0) ||
    phase === "done" ||
    phase === "cancelled";

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1264px] flex-wrap items-center justify-between gap-2 px-3 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-[18px] font-semibold tracking-tight text-ink">
              Ripple
            </span>
            {isPractice ? (
              <span className="rounded-lg border border-caution bg-card px-2 py-1 text-[14px] font-medium leading-5 text-caution">
                Practice data
              </span>
            ) : null}
            {!showForm && lastRequest ? (
              <span className="text-[14px] leading-5 text-quiet">
                {lastRequest.event}, for {lastRequest.businessType} in{" "}
                {lastRequest.city}
              </span>
            ) : null}
          </div>

          {!showForm ? (
            <button
              type="button"
              onClick={handleNewEvent}
              className="min-h-[44px] cursor-pointer rounded-lg border border-line bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page"
            >
              New event
            </button>
          ) : null}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1264px] flex-1 flex-col gap-6 px-3 py-8">
        {showForm ? (
          <div className="flex flex-col gap-4">
            {isTooLittleNews ? (
              <div
                role="alert"
                className="mx-auto w-full max-w-2xl rounded-lg border border-caution bg-card p-4 text-[14px] font-medium leading-5 text-caution"
              >
                {FAILURE_MESSAGES.too_little_news}
              </div>
            ) : null}
            <EventForm
              key={isTooLittleNews ? "too-little-news" : "fresh"}
              onSubmit={handleStart}
              onOpenSaved={onOpenSaved}
              initialValue={lastRequest ?? undefined}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <section
              aria-label="Run summary and status"
              className="flex flex-col gap-4 rounded-lg border border-line bg-card p-6"
            >
              <RunStatus
                phase={phase}
                run={run}
                error={error}
                onStop={cancel}
                onRetry={lastRequest ? handleRetry : undefined}
                onOpenSaved={onOpenSaved}
              />

              {run?.summary ? (
                <ReportList
                  summary={run.summary}
                  summarySourceIds={run.summarySourceIds}
                  sources={run.sources}
                />
              ) : null}

              {run && run.notices.length > 0 ? (
                <NoticeList notices={run.notices} />
              ) : null}
            </section>

            <div className="grid grid-cols-1 gap-4 min-[1264px]:grid-cols-[minmax(0,1fr)_336px] min-[1264px]:items-start">
              <div className="min-w-0 min-[1264px]:sticky min-[1264px]:top-6">
                <RippleMap
                  nodes={run?.nodes ?? []}
                  links={run?.links ?? []}
                  selectedLinkId={activeLinkId}
                  onSelectLink={(id) => handleSelectLink(id, false)}
                />
              </div>

              <div ref={evidenceContainerRef} className="min-w-0">
                <EvidencePanel
                  link={activeLink}
                  fromLabel={activeFromLabel}
                  toLabel={activeToLabel}
                  sources={run?.sources ?? []}
                  runStartedAt={run?.startedAt}
                  isDone={phase === "done"}
                />
              </div>
            </div>

            {showActionsSection ? (
              <ActionList
                actions={run?.actions ?? []}
                links={run?.links ?? []}
                nodes={run?.nodes ?? []}
                isDone={phase === "done"}
                isCancelled={phase === "cancelled"}
                onSelectLink={(id) => handleSelectLink(id, true)}
              />
            ) : null}
          </div>
        )}
      </main>

      {showForm || !showActionsSection ? (
        <footer className="border-t border-line bg-card">
          <div className="mx-auto w-full max-w-[1264px] px-3 py-4">
            <p className="text-[14px] leading-5 text-quiet">
              Based on public sources. Not financial advice.
            </p>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
