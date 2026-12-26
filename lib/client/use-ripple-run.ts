"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAccessCode } from "@/lib/client/access-code";
import { readRippleStream } from "@/lib/client/read-stream";
import { applyEvent } from "@/lib/client/reduce-run";
import type { ApiError, RippleRequest, RippleRun } from "@/lib/ripple/types";

function isDevPracticeEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_RIPPLE_PRACTICE === "1"
  );
}

export const ACCESS_CODE_HEADER = "x-ripple-code";

export type RunPhase =
  | "idle"
  | "running"
  | "done"
  | "failed"
  | "cancelled"
  | "refused";

export type RefusalKind = ApiError["error"];

export type RunFetcher = (
  request: RippleRequest,
  signal: AbortSignal,
  accessCode: string,
) => Promise<Response> | Response;

export interface StartRunOptions {
  accessCode?: string;
}

export interface UseRippleRunOptions {
  /** Override how a run response is obtained (used by tests and B7). */
  fetcher?: RunFetcher;
  /** Override practice stream pacing in ms. */
  practiceDelayMs?: number;
  /** Optional explicit practice flag (defaults to dev env check). */
  practiceMode?: boolean;
}

export interface UseRippleRunState {
  phase: RunPhase;
  run: RippleRun | null;
  error: string | null;
  refusalKind: RefusalKind | null;
  skippedLines: number;
  isPractice: boolean;
  start: (request: RippleRequest, options?: StartRunOptions) => void;
  cancel: () => void;
  reset: () => void;
}

async function readRefusal(
  response: Response,
  sentAccessCode: boolean,
): Promise<{ kind: RefusalKind; message: string }> {
  let bodyError: string | undefined;
  let bodyMessage: string | undefined;

  try {
    const body = (await response.json()) as {
      error?: unknown;
      message?: unknown;
    };
    if (typeof body?.error === "string") bodyError = body.error;
    if (typeof body?.message === "string" && body.message.trim().length > 0) {
      bodyMessage = body.message.trim();
    }
  } catch {
    // Non-JSON error body; fall back by HTTP status below.
  }

  if (response.status === 401 || bodyError === "access_code") {
    return {
      kind: "access_code",
      message: sentAccessCode
        ? "That code didn't work."
        : "Enter the access code to start a live run.",
    };
  }

  if (response.status === 503 || bodyError === "not_configured") {
    return {
      kind: "not_configured",
      message: "Live runs aren't set up yet. You can open the saved example.",
    };
  }

  if (response.status === 400 || bodyError === "invalid_request") {
    return {
      kind: "invalid_request",
      message:
        bodyMessage ??
        "Check your event, business type, city, and purchases and try again.",
    };
  }

  return {
    kind: "failed",
    message:
      bodyMessage ??
      "This request could not start. Check your details and try again.",
  };
}

export function useRippleRun(
  options: UseRippleRunOptions = {},
): UseRippleRunState {
  const { fetcher, practiceDelayMs, practiceMode } = options;
  const isPractice = practiceMode ?? isDevPracticeEnabled();

  const [phase, setPhase] = useState<RunPhase>("idle");
  const [run, setRun] = useState<RippleRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refusalKind, setRefusalKind] = useState<RefusalKind | null>(null);
  const [skippedLines, setSkippedLines] = useState(0);

  const runSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const fetcherRef = useRef(fetcher);
  const practiceRef = useRef(isPractice);
  const delayRef = useRef(practiceDelayMs);

  useEffect(() => {
    fetcherRef.current = fetcher;
    practiceRef.current = isPractice;
    delayRef.current = practiceDelayMs;
  }, [fetcher, isPractice, practiceDelayMs]);

  useEffect(() => {
    const abortActive = () => {
      runSeqRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
    window.addEventListener("pagehide", abortActive);
    return () => {
      window.removeEventListener("pagehide", abortActive);
      abortActive();
    };
  }, []);

  const start = useCallback(
    (request: RippleRequest, startOptions?: StartRunOptions) => {
      // Immediately cancel any previous run before starting the new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      runSeqRef.current += 1;
      const myRunId = runSeqRef.current;

      const accessCode = (
        startOptions?.accessCode ?? getAccessCode()
      ).trim();

      setPhase("running");
      setRun(null);
      setError(null);
      setRefusalKind(null);
      setSkippedLines(0);

      const isStale = () =>
        myRunId !== runSeqRef.current || controller.signal.aborted;

      void (async () => {
        try {
          let response: Response;
          if (fetcherRef.current) {
            response = await fetcherRef.current(
              request,
              controller.signal,
              accessCode,
            );
          } else if (
            process.env.NODE_ENV !== "production" &&
            practiceRef.current
          ) {
            const { createPracticeResponse } = await import(
              "@/lib/client/practice-stream"
            );
            response = createPracticeResponse({
              request,
              signal: controller.signal,
              delayMs: delayRef.current,
            });
          } else {
            const headers: Record<string, string> = {
              "Content-Type": "application/json",
            };
            if (accessCode.length > 0) {
              headers[ACCESS_CODE_HEADER] = accessCode;
            }
            response = await fetch("/api/ripple", {
              method: "POST",
              headers,
              body: JSON.stringify(request),
              signal: controller.signal,
            });
          }

          if (isStale()) return;

          if (!response.ok) {
            const refusal = await readRefusal(response, accessCode.length > 0);
            if (isStale()) return;
            setError(refusal.message);
            setRefusalKind(refusal.kind);
            setPhase("refused");
            return;
          }

          const result = await readRippleStream(
            response,
            (event) => {
              if (isStale()) return;
              // Never alter or repair engine data here; just reduce valid events.
              setRun((current) => applyEvent(current, event));
            },
            controller.signal,
            process.env.NODE_ENV !== "production"
              ? (rawLine) => {
                  console.warn(
                    "Ripple stream contract mismatch (skipped line):",
                    rawLine,
                  );
                }
              : undefined,
          );

          if (isStale()) return;

          setSkippedLines(result.skippedLines);

          if (result.outcome === "done") {
            setPhase("done");
          } else if (result.outcome === "error") {
            setError(result.errorMessage ?? "This run didn't finish.");
            setPhase("failed");
          } else if (result.outcome === "incomplete") {
            setError(
              result.errorMessage ?? "The stream stopped before finishing.",
            );
            setPhase("failed");
          }
        } catch (err) {
          if (isStale()) return;
          const message =
            err instanceof Error && err.message.trim().length > 0
              ? err.message
              : "We can't reach Ripple. Check your connection and try again.";
          setError(message);
          setPhase("failed");
        } finally {
          if (abortRef.current === controller) {
            abortRef.current = null;
          }
        }
      })();
    },
    [],
  );

  const cancel = useCallback(() => {
    runSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase((current) => (current === "running" ? "cancelled" : current));
  }, []);

  const reset = useCallback(() => {
    runSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase("idle");
    setRun(null);
    setError(null);
    setRefusalKind(null);
    setSkippedLines(0);
  }, []);

  return {
    phase,
    run,
    error,
    refusalKind,
    skippedLines,
    isPractice,
    start,
    cancel,
    reset,
  };
}
