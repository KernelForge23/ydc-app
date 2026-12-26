"use client";

import { useMemo, useState } from "react";
import { EventForm } from "@/components/event-form";
import { RippleMap } from "@/components/ripple-map";
import { StatusLabel } from "@/components/status-label";
import { useRippleRun } from "@/lib/client/use-ripple-run";
import type { RippleRequest } from "@/lib/ripple/types";

export default function Home() {
  const { phase, run, error, isPractice, start, cancel, reset } =
    useRippleRun();
  const [lastRequest, setLastRequest] = useState<RippleRequest | null>(null);
  const [userSelectedLinkId, setUserSelectedLinkId] = useState<string | null>(
    null,
  );
  const [hasUserSelected, setHasUserSelected] = useState(false);

  function handleStart(request: RippleRequest) {
    setLastRequest(request);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    start(request);
  }

  function handleNewEvent() {
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    reset();
  }

  function handleSelectLink(linkId: string) {
    setHasUserSelected(true);
    setUserSelectedLinkId(linkId);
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
            {phase !== "idle" && lastRequest ? (
              <span className="text-[14px] leading-5 text-quiet">
                {lastRequest.event}, for {lastRequest.businessType} in{" "}
                {lastRequest.city}
              </span>
            ) : null}
          </div>

          {phase !== "idle" ? (
            <button
              type="button"
              onClick={handleNewEvent}
              className="min-h-[44px] rounded-lg border border-line bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page"
            >
              New event
            </button>
          ) : null}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1264px] flex-1 flex-col gap-6 px-3 py-8">
        {phase === "idle" ? (
          <EventForm onSubmit={handleStart} />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-line bg-card p-6">
              <div className="max-w-3xl">
                <p
                  role="status"
                  aria-live="polite"
                  className="text-[14px] font-medium leading-5 text-quiet"
                >
                  {phase === "running"
                    ? "Receiving updates…"
                    : phase === "done"
                      ? "Done."
                      : phase === "cancelled"
                        ? "Stopped. This map is not complete."
                        : phase === "refused"
                          ? "Could not start this run."
                          : "This run didn't finish."}
                </p>
                {run?.summary ? (
                  <p className="mt-2 text-[16px] leading-6 text-ink">
                    {run.summary}
                  </p>
                ) : (
                  <p className="mt-2 text-[16px] leading-6 text-quiet">
                    Finding recent reports…
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {phase === "running" ? (
                  <button
                    type="button"
                    onClick={cancel}
                    className="min-h-[44px] rounded-lg border border-field bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page"
                  >
                    Stop
                  </button>
                ) : null}
                {lastRequest ? (
                  <button
                    type="button"
                    onClick={() => handleStart(lastRequest)}
                    className="min-h-[44px] rounded-lg bg-accent px-4 py-2 text-[14px] font-medium text-card hover:opacity-95"
                  >
                    Start again
                  </button>
                ) : null}
              </div>
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-caution bg-card p-4 text-[14px] font-medium leading-5 text-caution"
              >
                {error}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 min-[1264px]:grid-cols-[minmax(0,1fr)_336px]">
              <RippleMap
                nodes={run?.nodes ?? []}
                links={run?.links ?? []}
                selectedLinkId={activeLinkId}
                onSelectLink={handleSelectLink}
              />

              <aside
                aria-label="Selected link preview"
                className="flex flex-col gap-4 rounded-lg border border-line bg-card p-6"
              >
                {activeLink ? (
                  <>
                    <div className="flex flex-col gap-2">
                      <h2 className="text-[18px] font-semibold leading-7 text-ink">
                        {activeFromLabel} → {activeToLabel}
                      </h2>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusLabel status={activeLink.status} />
                        {activeLink.score !== null &&
                        activeLink.status !== "checking" &&
                        activeLink.status !== "unproven" ? (
                          <span className="text-[14px] font-semibold text-ink">
                            {activeLink.score} / 100
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-[16px] leading-6 text-ink">
                      {activeLink.claim}
                    </p>
                    <p className="text-[14px] leading-5 text-quiet">
                      Full quotes, sources, and score breakdown open here in
                      Phase B5.
                    </p>
                  </>
                ) : (
                  <p className="text-[16px] leading-6 text-quiet">
                    Select any link to see its evidence.
                  </p>
                )}
              </aside>
            </div>

            {run && run.actions.length > 0 ? (
              <section className="rounded-lg border border-line bg-card p-6">
                <h2 className="text-[18px] font-semibold leading-7 text-ink">
                  What to do this week
                </h2>
                <ol className="mt-2 flex list-decimal flex-col gap-2 pl-6 text-[16px] leading-6 text-ink">
                  {run.actions.map((action) => (
                    <li key={action.id}>{action.text}</li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
        )}
      </main>

      <footer className="border-t border-line bg-card">
        <div className="mx-auto w-full max-w-[1264px] px-3 py-4">
          <p className="text-[14px] leading-5 text-quiet">
            Based on public sources. Not financial advice.
          </p>
        </div>
      </footer>
    </div>
  );
}
