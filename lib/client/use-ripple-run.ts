"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPracticeResponse,
  isPracticeModeEnabled,
} from "@/lib/client/practice-stream";
import { readRippleStream } from "@/lib/client/read-stream";
import { applyEvent } from "@/lib/client/reduce-run";
import type { RippleRequest, RippleRun } from "@/lib/ripple/types";

export type RunPhase =
  | "idle"
  | "running"
  | "done"
  | "failed"
  | "cancelled"
  | "refused";

export type RunFetcher = (
  request: RippleRequest,
  signal: AbortSignal,
) => Promise<Response> | Response;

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
  skippedLines: number;
  isPractice: boolean;
  start: (request: RippleRequest) => void;
  cancel: () => void;
  reset: () => void;
}

async function readApiErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body?.message === "string" && body.message.trim().length > 0) {
      return body.message;
    }
  } catch {
    // Fall back to a plain default message below
  }
  return "This request could not start. Check your details and try again.";
}

export function useRippleRun(
  options: UseRippleRunOptions = {},
): UseRippleRunState {
  const { fetcher, practiceDelayMs, practiceMode } = options;
  const isPractice = practiceMode ?? isPracticeModeEnabled();

  const [phase, setPhase] = useState<RunPhase>("idle");
  const [run, setRun] = useState<RippleRun | null>(null);
  const [error, setError] = useState<string | null>(null);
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
    return () => {
      runSeqRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const start = useCallback((request: RippleRequest) => {
    // Immediately cancel any previous run before starting the new one.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    runSeqRef.current += 1;
    const myRunId = runSeqRef.current;

    setPhase("running");
    setRun(null);
    setError(null);
    setSkippedLines(0);

    const isStale = () =>
      myRunId !== runSeqRef.current || controller.signal.aborted;

    void (async () => {
      try {
        let response: Response;
        if (fetcherRef.current) {
          response = await fetcherRef.current(request, controller.signal);
        } else if (practiceRef.current) {
          response = createPracticeResponse({
            request,
            signal: controller.signal,
            delayMs: delayRef.current,
          });
        } else {
          response = await fetch("/api/ripple", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request),
            signal: controller.signal,
          });
        }

        if (isStale()) return;

        if (!response.ok) {
          const message = await readApiErrorMessage(response);
          if (isStale()) return;
          setError(message);
          setPhase("refused");
          return;
        }

        const result = await readRippleStream(
          response,
          (event) => {
            if (isStale()) return;
            setRun((current) => applyEvent(current, event));
          },
          controller.signal,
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
  }, []);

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
    setSkippedLines(0);
  }, []);

  return { phase, run, error, skippedLines, isPractice, start, cancel, reset };
}
