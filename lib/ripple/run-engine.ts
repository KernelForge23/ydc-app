import { randomUUID } from "node:crypto";
import { AiError } from "../ai/gemini";
import { isOutOfCredit, YouError } from "../you/http";
import { addOpposing, challengeLinks } from "./challenge";
import { findCompanies, wantsCompanies, type FoundCompany } from "./companies";
import { findEvent, StopRun } from "./find-event";
import { gatherEvidence } from "./gather-evidence";
import { proposeLinks } from "./propose-links";
import { streamEventSchema } from "./schema";
import type { RippleLink, RippleRequest, RippleStreamEvent, Source } from "./types";
import { usableLinks, writeActions } from "./write-actions";

const TIME_LIMIT_MS = 110_000;

interface StepOptions {
  signal: AbortSignal;
  now: Date;
}

const steps = { findEvent, proposeLinks, gatherEvidence, challengeLinks, writeActions, findCompanies };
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
  let hasActions = false;
  let hasCompanies = false;
  let hasNoCredit = false;
  let failedLinks = 0;
  let eventId = "";

  const send = (event: RippleStreamEvent) => {
    if (signal?.aborted) return;
    if (!streamEventSchema.safeParse(event).success) {
      console.error(`Ripple did not send a broken "${event.type}" event`);
      return;
    }
    if (event.type === "link") links.set(event.link.id, event.link);
    if (event.type === "node" && event.node.kind === "event") eventId = event.node.id;
    if (event.type === "action") hasActions = true;
    if (event.type === "company") hasCompanies = true;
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

    // The news can say the opposite of what was typed, and then every step follows the news.
    const about = { ...request, event: found.event };
    // Nothing waits for the companies, except the end of the run.
    await Promise.all([drawMap(about, found.summary, options), wantsCompanies() && addCompanies(about, options)]);
  }

  /** Extra cards beside the map. Without them the run is still complete. */
  async function addCompanies(about: RippleRequest, options: StepOptions): Promise<void> {
    const onFound = ({ card, sources: own }: FoundCompany) => {
      // A source that the map already uses may hold a date that this one lacks.
      for (const source of own) if (!sources.has(source.id)) sendWork({ type: "source", source });
      sendWork({ type: "company", company: card });
    };
    await deps.findCompanies(about, { ...options, onFound }).catch((error: unknown) => {
      if (!stop.signal.aborted) logFailure("companies", error);
    });
  }

  async function drawMap(about: RippleRequest, summary: string, options: StepOptions): Promise<void> {
    const map = await deps.proposeLinks(about, summary, options);
    for (const node of map.nodes) sendWork({ type: "node", node });
    for (const link of map.links) sendWork({ type: "link", link });

    // The sceptic starts at once, but its results wait until each link has its own label.
    const [challenge] = await Promise.all([
      deps.challengeLinks(map, about, options).catch(carryOn("opposing evidence")),
      deps.gatherEvidence(map, { ...options, send: sendWork }).then((evidence) => {
        failedLinks = evidence.failedLinks;
        if (evidence.isOutOfCredit) hasNoCredit = true;
      }),
    ]);
    if (challenge && isWorking) {
      const changed = addOpposing(challenge, [...links.values()], [...sources.values()], now);
      for (const source of changed.sources) sendWork({ type: "source", source });
      for (const link of changed.links) sendWork({ type: "link", link });
      isChallenged = true;
    }

    const usable = usableLinks([...links.values()], eventId);
    if (usable.length === 0 || !isWorking) return;
    const actions = await deps
      .writeActions(about, usable, [...sources.values()], options)
      .catch(carryOn("actions"));
    for (const action of actions ?? []) sendWork({ type: "action", action });
  }

  /** For steps that the map can do without. What is missing becomes a notice at the end. */
  const carryOn = (step: string) => (error: unknown) => {
    if (!stop.signal.aborted) logFailure(step, error);
    if (isOutOfCredit(error)) hasNoCredit = true;
    return null;
  };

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
    const notify = (id: string, message: string) => send({ type: "notice", notice: { id, message } });
    const count = (number: number) => (number === 1 ? "1 link" : `${number} links`);

    if (unfinished.length > 0) notify("notice-time", `We ran out of time on ${count(unfinished.length)}.`);
    if (hasNoCredit) {
      // One cause gets one notice, however many calls it stopped.
      notify("notice-credit", "Our search credit has run out, so parts of this map could not be checked.");
    } else {
      if (failedLinks > 0) notify("notice-evidence", `We couldn't check ${count(failedLinks)} on this run.`);
      if (!isChallenged) notify("notice-opposing", "We couldn't look for opposing evidence on this run.");
    }
    if (usableLinks([...links.values()], eventId).length === 0) {
      notify("notice-actions", "There isn't enough evidence to suggest actions.");
    } else if (!hasActions) {
      notify("notice-actions", "We couldn't suggest actions on this run.");
    }
    // Without credit there is already a notice, and one cause gets only one.
    if (wantsCompanies() && !hasCompanies && !hasNoCredit) {
      notify("notice-companies", "Company details weren't available on this run.");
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
  if (isOutOfCredit(error)) return "Our search credit has run out, so live runs are paused. Please open the saved example.";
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
