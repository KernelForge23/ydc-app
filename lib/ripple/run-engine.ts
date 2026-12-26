import { randomUUID } from "node:crypto";
import { AiError } from "../ai/gemini";
import { YouError } from "../you/http";
import { addOpposing, challengeLinks } from "./challenge";
import { findEvent, StopRun } from "./find-event";
import { gatherEvidence } from "./gather-evidence";
import { proposeLinks } from "./propose-links";
import { streamEventSchema } from "./schema";
import type { RippleLink, RippleRequest, RippleStreamEvent, Source } from "./types";

const TIME_LIMIT_MS = 110_000;

const steps = { findEvent, proposeLinks, gatherEvidence, challengeLinks };
export type EngineSteps = typeof steps;

export interface EngineOptions {
  /** Gets each event the moment it is ready. */
  emit: (event: RippleStreamEvent) => void;
  /** Stops the run when the user leaves. Nothing is sent after that. */
  signal?: AbortSignal;
  now?: Date;
  timeLimitMs?: number;
  /** For tests. */
  deps?: EngineSteps;
}

/**
 * Runs every step and sends each result as it arrives. It never throws, and it always
 * sends exactly one last event, "done" or "error", unless the user has left.
 */
export async function runEngine(
  request: RippleRequest,
  { emit, signal, now = new Date(), timeLimitMs = TIME_LIMIT_MS, deps = steps }: EngineOptions,
): Promise<void> {
  const links = new Map<string, RippleLink>();
  const sources = new Map<string, Source>();
  const stop = new AbortController();
  let isWorking = true;
  let isOutOfTime = false;
  let isChallenged = false;

  const send = (event: RippleStreamEvent) => {
    if (signal?.aborted) return;
    if (!streamEventSchema.safeParse(event).success) {
      console.error(`Ripple did not send a broken "${event.type}" event`);
      return;
    }
    if (event.type === "link") links.set(event.link.id, event.link);
    if (event.type === "source") sources.set(event.source.id, event.source);
    emit(event);
  };
  /** For the steps, which may still be busy for a moment after the run has ended. */
  const sendWork = (event: RippleStreamEvent) => {
    if (isWorking) send(event);
  };

  async function work(): Promise<void> {
    const options = { signal: stop.signal, now };
    const found = await deps.findEvent(request.event, {
      ...options,
      onReports: (sources) => sources.forEach((source) => sendWork({ type: "source", source })),
    });
    sendWork({ type: "summary", text: found.summary, sourceIds: found.summarySourceIds });
    for (const notice of found.notices) sendWork({ type: "notice", notice });

    const map = await deps.proposeLinks(request, found.summary, options);
    for (const node of map.nodes) sendWork({ type: "node", node });
    for (const link of map.links) sendWork({ type: "link", link });

    // The sceptic starts at once, but its results wait until each link has its own label.
    const [challenge] = await Promise.all([
      deps.challengeLinks(map, request, options).catch((error: unknown) => {
        if (!stop.signal.aborted) logFailure("opposing evidence", error);
        return null;
      }),
      deps.gatherEvidence(map, { ...options, send: sendWork }),
    ]);
    if (!challenge || !isWorking) return;
    const changed = addOpposing(challenge, [...links.values()], [...sources.values()], now);
    for (const source of changed.sources) sendWork({ type: "source", source });
    for (const link of changed.links) sendWork({ type: "link", link });
    isChallenged = true;
  }

  const leave = () => stop.abort();
  signal?.addEventListener("abort", leave, { once: true });
  const timer = setTimeout(() => {
    isOutOfTime = true;
    stop.abort();
  }, timeLimitMs);

  try {
    if (signal?.aborted) return;
    send({ type: "start", id: `run-${randomUUID()}`, startedAt: now.toISOString(), request });
    // A step that doesn't stop when told to must not hold up the end of the run.
    await Promise.race([work(), whenStopped(stop.signal)]);
    isWorking = false;
    finish();
  } catch (error) {
    isWorking = false;
    if (signal?.aborted) return;
    if (isOutOfTime && links.size > 0) finish();
    else send({ type: "error", message: explain(error, isOutOfTime) });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", leave);
    stop.abort();
  }

  /** No link may still be "checking" when a run is done. */
  function finish(): void {
    const unfinished = [...links.values()].filter(({ status }) => status === "checking");
    for (const link of unfinished) send({ type: "link", link: { ...link, status: "unproven" } });
    if (unfinished.length > 0) {
      const count = unfinished.length === 1 ? "1 link" : `${unfinished.length} links`;
      send({ type: "notice", notice: { id: "notice-time", message: `We ran out of time on ${count}.` } });
    }
    if (!isChallenged) {
      send({ type: "notice", notice: { id: "notice-opposing", message: "We couldn't look for opposing evidence on this run." } });
    }
    send({ type: "done" });
  }
}

const whenStopped = (signal: AbortSignal): Promise<never> =>
  new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("stopped")), { once: true });
  });

/** A plain message for the user. Technical details go to the log, and never hold keys. */
function explain(error: unknown, isOutOfTime: boolean): string {
  if (error instanceof StopRun) return error.message;
  if (isOutOfTime) return "This took too long, so we stopped. Please try again.";
  logFailure("run", error);
  return isOurError(error)
    ? "A service we rely on is not answering. Please try again in a minute, or open the saved example."
    : "Something went wrong on our side. Please try again, or open the saved example.";
}

const isOurError = (error: unknown): error is Error =>
  error instanceof YouError || error instanceof AiError;

/** Our own errors are safe to log. Of any other, only the name is. */
function logFailure(step: string, error: unknown): void {
  const reason = isOurError(error) ? error.message : error instanceof Error ? error.name : "unknown";
  console.error(`Ripple ${step} failed: ${reason}`);
}
