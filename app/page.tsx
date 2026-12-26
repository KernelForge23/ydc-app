"use client";

import { useState } from "react";
import { EventForm } from "@/components/event-form";
import { StatusLabel } from "@/components/status-label";
import { useRippleRun } from "@/lib/client/use-ripple-run";
import type { RippleRequest } from "@/lib/ripple/types";

export default function Home() {
  const { phase, run, error, isPractice, start, cancel, reset } =
    useRippleRun();
  const [lastRequest, setLastRequest] = useState<RippleRequest | null>(null);

  function handleStart(request: RippleRequest) {
    setLastRequest(request);
    start(request);
  }

  function handleNewEvent() {
    reset();
  }

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-4">
            <span className="text-[18px] font-semibold tracking-tight text-ink">
              Ripple
            </span>
            {isPractice ? (
              <span className="rounded-lg border border-caution bg-card px-2 py-1 text-[14px] font-medium leading-5 text-caution">
                Practice data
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

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        {phase === "idle" ? (
          <EventForm onSubmit={handleStart} />
        ) : (
          <section
            aria-label="Live run progress"
            className="mx-auto flex w-full max-w-3xl flex-col gap-6 rounded-lg border border-line bg-card p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
              <div>
                <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
                  {lastRequest?.event ?? "Ripple run"}
                </h1>
                {lastRequest ? (
                  <p className="mt-2 text-[16px] leading-6 text-quiet">
                    {lastRequest.businessType} in {lastRequest.city}
                  </p>
                ) : null}
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-2 text-[14px] font-medium leading-5 text-quiet"
                >
                  {phase === "running"
                    ? "Receiving updates…"
                    : phase === "done"
                      ? "Done."
                      : phase === "cancelled"
                        ? "Stopped. This list is not complete."
                        : phase === "refused"
                          ? "Could not start this run."
                          : "This run didn't finish."}
                </p>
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
                    onClick={() => start(lastRequest)}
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
                className="rounded-lg border border-caution bg-page p-4 text-[14px] font-medium leading-5 text-caution"
              >
                {error}
              </p>
            ) : null}

            {run?.summary ? (
              <div>
                <h2 className="text-[18px] font-semibold leading-7 text-ink">
                  Summary
                </h2>
                <p className="mt-2 text-[16px] leading-6 text-ink">
                  {run.summary}
                </p>
              </div>
            ) : null}

            {run && run.nodes.length > 0 ? (
              <div>
                <h2 className="text-[18px] font-semibold leading-7 text-ink">
                  Effects ({run.nodes.length})
                </h2>
                <ul className="mt-2 flex flex-col gap-2">
                  {run.nodes.map((node) => (
                    <li
                      key={node.id}
                      className="rounded-lg border border-line bg-page px-4 py-2 text-[16px] leading-6 text-ink"
                    >
                      <span className="font-medium">{node.label}</span>{" "}
                      <span className="text-[14px] text-quiet">
                        (Level {node.level}, {node.direction})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {run && run.links.length > 0 ? (
              <div>
                <h2 className="text-[18px] font-semibold leading-7 text-ink">
                  Links ({run.links.length})
                </h2>
                <ul className="mt-2 flex flex-col gap-2">
                  {run.links.map((link) => (
                    <li
                      key={link.id}
                      className="flex flex-col gap-2 rounded-lg border border-line bg-page p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusLabel status={link.status} />
                        {link.score !== null ? (
                          <span className="text-[14px] font-medium text-quiet">
                            {link.score} / 100
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[16px] leading-6 text-ink">
                        {link.claim}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {run && run.actions.length > 0 ? (
              <div>
                <h2 className="text-[18px] font-semibold leading-7 text-ink">
                  What to do this week
                </h2>
                <ol className="mt-2 flex list-decimal flex-col gap-2 pl-6 text-[16px] leading-6 text-ink">
                  {run.actions.map((action) => (
                    <li key={action.id}>{action.text}</li>
                  ))}
                </ol>
              </div>
            ) : null}

            {run && run.notices.length > 0 ? (
              <div>
                <h2 className="text-[18px] font-semibold leading-7 text-ink">
                  Notices
                </h2>
                <ul className="mt-2 flex flex-col gap-2 text-[14px] leading-5 text-quiet">
                  {run.notices.map((notice) => (
                    <li key={notice.id}>{notice.message}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        )}
      </main>

      <footer className="border-t border-line bg-card">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-4 sm:px-6">
          <p className="text-[14px] leading-5 text-quiet">
            Based on public sources. Not financial advice.
          </p>
        </div>
      </footer>
    </div>
  );
}
