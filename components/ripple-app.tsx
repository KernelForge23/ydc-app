"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ActionList } from "@/components/action-list";
import { AskLink, type AskEntry } from "@/components/ask-link";
import { CompanyCards } from "@/components/company-cards";
import { EventForm } from "@/components/event-form";
import { EvidencePanel } from "@/components/evidence-panel";
import { LinkList } from "@/components/link-list";
import { NoticeList } from "@/components/notice-list";
import { ReportList } from "@/components/report-list";
import { RippleMap } from "@/components/ripple-map";
import {
  FAILURE_MESSAGES,
  RunStatus,
  classifyRunFailure,
} from "@/components/run-status";
import { WhatIf } from "@/components/what-if";
import { getAccessCode, setAccessCode } from "@/lib/client/access-code";
import {
  formatSavedRunDate,
  triggerRunDownload,
} from "@/lib/client/saved-run";
import {
  ACCESS_CODE_HEADER,
  useRippleRun,
  type UseRippleRunOptions,
} from "@/lib/client/use-ripple-run";
import { askAnswerSchema } from "@/lib/ripple/schema";
import type {
  AskRequest,
  RippleLink,
  RippleRequest,
  RippleRun,
} from "@/lib/ripple/types";

export type AskFetcher = (
  request: AskRequest,
  signal: AbortSignal,
  accessCode: string,
) => Promise<Response> | Response;

export interface RippleAppProps {
  /** Optional overrides (used by tests; unused in normal app rendering). */
  runOptions?: UseRippleRunOptions;
  /** Optional override for POST /api/ask (used by tests). */
  askFetcher?: AskFetcher;
  /** Validated real saved bakery run (from data/bakery-run.json once captured). */
  savedRun?: RippleRun | null;
  /** Optional custom handler when opening saved example (used by tests). */
  onOpenSaved?: () => void;
}

async function readAskError(
  response: Response,
  sentAccessCode: boolean,
): Promise<{ message: string; needsAccessCode: boolean }> {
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
    // Non-JSON reply; fall back by status code below.
  }

  if (response.status === 401 || bodyError === "access_code") {
    return {
      needsAccessCode: true,
      message: sentAccessCode
        ? "That code didn't work."
        : "Enter the access code to ask a question.",
    };
  }

  if (response.status === 503 || bodyError === "not_configured") {
    return {
      needsAccessCode: false,
      message: bodyMessage ?? "Questions are not set up here yet.",
    };
  }

  if (response.status === 400 || bodyError === "invalid_request") {
    return {
      needsAccessCode: false,
      message:
        bodyMessage ??
        "Check your question and try again (up to 200 characters).",
    };
  }

  return {
    needsAccessCode: false,
    message:
      bodyMessage ?? "We couldn't get an answer. Please try again in a minute.",
  };
}

export function RippleApp({
  runOptions,
  askFetcher,
  savedRun = null,
  onOpenSaved,
}: RippleAppProps = {}) {
  const { phase, run, error, refusalKind, isPractice, start, cancel, reset } =
    useRippleRun(runOptions);
  const [lastRequest, setLastRequest] = useState<RippleRequest | null>(null);
  const [userSelectedLinkId, setUserSelectedLinkId] = useState<string | null>(
    null,
  );
  const [hasUserSelected, setHasUserSelected] = useState(false);
  const [isShowingSaved, setIsShowingSaved] = useState(false);
  const [accessCodeValue, setAccessCodeValue] = useState<string | null>(null);
  const [codeBoxKeptOpen, setCodeBoxKeptOpen] = useState(false);
  const [askEntries, setAskEntries] = useState<Record<string, AskEntry>>({});
  const [calculatorSession, setCalculatorSession] = useState(0);
  const evidenceContainerRef = useRef<HTMLDivElement>(null);
  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const accessCodeInputRef = useRef<HTMLInputElement>(null);
  const askControllersRef = useRef<Map<string, AbortController>>(new Map());
  const askSessionRef = useRef(0);
  const askFetcherRef = useRef(askFetcher);

  useEffect(() => {
    askFetcherRef.current = askFetcher;
  }, [askFetcher]);

  function abortAllAsks() {
    askSessionRef.current += 1;
    for (const controller of askControllersRef.current.values()) {
      controller.abort();
    }
    askControllersRef.current.clear();
  }

  useEffect(() => {
    const controllers = askControllersRef.current;
    const abortActive = () => {
      askSessionRef.current += 1;
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
    };
    window.addEventListener("pagehide", abortActive);
    return () => {
      window.removeEventListener("pagehide", abortActive);
      abortActive();
    };
  }, []);

  const canOpenSaved = Boolean(savedRun || onOpenSaved);
  const activeRun = isShowingSaved && savedRun ? savedRun : run;
  const effectivePhase = isShowingSaved && savedRun ? "done" : phase;
  const activeRequest =
    isShowingSaved && savedRun ? savedRun.request : lastRequest;

  const isTooLittleNews =
    !isShowingSaved &&
    (phase === "failed" || phase === "refused") &&
    classifyRunFailure(error) === "too_little_news";
  const isAccessRefusal =
    !isShowingSaved && phase === "refused" && refusalKind === "access_code";
  const isInvalidRefusal =
    !isShowingSaved && phase === "refused" && refusalKind === "invalid_request";
  const isNotConfiguredRefusal =
    !isShowingSaved && phase === "refused" && refusalKind === "not_configured";

  const showAccessCodeBox = codeBoxKeptOpen || isAccessRefusal;

  // Focus the access-code box whenever the server asks for one (401).
  useEffect(() => {
    if (isAccessRefusal) {
      accessCodeInputRef.current?.focus();
    }
  }, [isAccessRefusal]);

  const showForm =
    !isShowingSaved &&
    (phase === "idle" ||
      isTooLittleNews ||
      isAccessRefusal ||
      isInvalidRefusal ||
      isNotConfiguredRefusal);

  function resolveCurrentCode(): string {
    return accessCodeValue !== null ? accessCodeValue : getAccessCode();
  }

  function handleAccessCodeChange(code: string) {
    setAccessCodeValue(code);
    setAccessCode(code);
  }

  function handleAsk(
    targetLinkId: string,
    request: AskRequest,
    question: string,
  ) {
    // Never send duplicate concurrent requests for the same link.
    if (askControllersRef.current.has(targetLinkId)) return;

    const controller = new AbortController();
    askControllersRef.current.set(targetLinkId, controller);
    const mySession = askSessionRef.current;
    const code = resolveCurrentCode().trim();

    setAskEntries((prev) => ({
      ...prev,
      [targetLinkId]: {
        status: "loading",
        question,
        needsAccessCode: prev[targetLinkId]?.needsAccessCode ?? false,
      },
    }));

    const isStale = () =>
      mySession !== askSessionRef.current || controller.signal.aborted;

    void (async () => {
      try {
        let response: Response;
        if (askFetcherRef.current) {
          response = await askFetcherRef.current(
            request,
            controller.signal,
            code,
          );
        } else {
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (code.length > 0) {
            headers[ACCESS_CODE_HEADER] = code;
          }
          response = await fetch("/api/ask", {
            method: "POST",
            headers,
            body: JSON.stringify(request),
            signal: controller.signal,
          });
        }

        if (isStale()) return;

        if (!response.ok) {
          const parsedError = await readAskError(response, code.length > 0);
          if (isStale()) return;
          setAskEntries((prev) => ({
            ...prev,
            [targetLinkId]: {
              status: "error",
              question,
              error: parsedError.message,
              needsAccessCode: parsedError.needsAccessCode,
            },
          }));
          return;
        }

        const rawJson: unknown = await response.json();
        if (isStale()) return;

        const parsed = askAnswerSchema.safeParse(rawJson);
        if (!parsed.success) {
          setAskEntries((prev) => ({
            ...prev,
            [targetLinkId]: {
              status: "error",
              question,
              error: "We received an unexpected reply. Please try again.",
              needsAccessCode: false,
            },
          }));
          return;
        }

        // Store strictly under targetLinkId so switching links never mixes answers.
        // Never mutate activeRun.links (an answer never changes label or score).
        setAskEntries((prev) => ({
          ...prev,
          [targetLinkId]: {
            status: "answered",
            question,
            answer: parsed.data,
            needsAccessCode: false,
          },
        }));
      } catch {
        if (isStale()) return;
        setAskEntries((prev) => ({
          ...prev,
          [targetLinkId]: {
            status: "error",
            question,
            error: "We can't reach Ripple right now. Check your connection and try again.",
            needsAccessCode: false,
          },
        }));
      } finally {
        if (askControllersRef.current.get(targetLinkId) === controller) {
          askControllersRef.current.delete(targetLinkId);
        }
      }
    })();
  }

  function handleStart(request: RippleRequest) {
    abortAllAsks();
    setAskEntries({});
    setCalculatorSession((n) => n + 1);
    setIsShowingSaved(false);
    setLastRequest(request);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    if (showAccessCodeBox) {
      setCodeBoxKeptOpen(true);
    }
    const code = resolveCurrentCode();
    setAccessCode(code);
    start(request, { accessCode: code });
  }

  function handleRetry() {
    if (!lastRequest) return;
    abortAllAsks();
    setAskEntries({});
    setCalculatorSession((n) => n + 1);
    setIsShowingSaved(false);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    start(lastRequest, { accessCode: resolveCurrentCode() });
  }

  function handleOpenSaved() {
    if (onOpenSaved) {
      onOpenSaved();
    }
    if (!savedRun) return;
    // Cancel and clear any live run and answers so saved and live state never mix.
    abortAllAsks();
    setAskEntries({});
    setCalculatorSession((n) => n + 1);
    reset();
    setLastRequest(null);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    setIsShowingSaved(true);
  }

  function handleNewEvent() {
    abortAllAsks();
    setAskEntries({});
    setCalculatorSession((n) => n + 1);
    setIsShowingSaved(false);
    setLastRequest(null);
    setUserSelectedLinkId(null);
    setHasUserSelected(false);
    reset();
  }

  function handleSelectLink(linkId: string, scrollToPanel = false) {
    setHasUserSelected(true);
    setUserSelectedLinkId(linkId);
    if (scrollToPanel) {
      const isPhone =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 899px)").matches;
      const target = isPhone
        ? document.querySelector<HTMLElement>(`[data-link-list-btn="${linkId}"]`)
        : evidenceContainerRef.current;
      if (typeof target?.scrollIntoView === "function") {
        target.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }
    }
  }

  function handleCloseLink(returnFocusToMap = false) {
    const previousId = activeLinkId;
    setHasUserSelected(true);
    setUserSelectedLinkId(null);
    if (returnFocusToMap && previousId && mapWrapperRef.current) {
      const trigger = mapWrapperRef.current.querySelector<HTMLButtonElement>(
        `[data-link-id="${previousId}"]`,
      );
      trigger?.focus();
    }
  }

  // Auto-select the first scored link until the user explicitly picks one.
  const firstScoredLinkId = useMemo(() => {
    if (!activeRun) return null;
    const found = activeRun.links.find((link) => link.status !== "checking");
    return found?.id ?? null;
  }, [activeRun]);

  const activeLinkId = hasUserSelected ? userSelectedLinkId : firstScoredLinkId;
  const activeLink = useMemo(() => {
    if (!activeRun || !activeLinkId) return null;
    return activeRun.links.find((link) => link.id === activeLinkId) ?? null;
  }, [activeRun, activeLinkId]);

  const activeFromLabel = useMemo(() => {
    if (!activeRun || !activeLink) return "";
    return (
      activeRun.nodes.find((node) => node.id === activeLink.from)?.label ?? ""
    );
  }, [activeRun, activeLink]);

  const activeToLabel = useMemo(() => {
    if (!activeRun || !activeLink) return "";
    return (
      activeRun.nodes.find((node) => node.id === activeLink.to)?.label ?? ""
    );
  }, [activeRun, activeLink]);

  const showActionsSection =
    Boolean(activeRun && activeRun.actions.length > 0) ||
    effectivePhase === "done" ||
    effectivePhase === "cancelled";

  const canDownloadRun =
    process.env.NODE_ENV !== "production" &&
    !isShowingSaved &&
    !isPractice &&
    phase === "done" &&
    run !== null &&
    run.links.every((link) => link.status !== "checking");

  const formKey =
    isTooLittleNews ||
    isAccessRefusal ||
    isInvalidRefusal ||
    isNotConfiguredRefusal
      ? "kept-answers"
      : "fresh";

  const savedLabel =
    isShowingSaved && savedRun
      ? `Saved example from ${formatSavedRunDate(savedRun.startedAt)}`
      : null;

  function renderAskSlot(link: RippleLink) {
    if (!activeRequest) return null;
    return (
      <AskLink
        key={link.id}
        linkId={link.id}
        claim={link.claim}
        event={activeRequest.event}
        city={activeRequest.city}
        isSavedExample={Boolean(isShowingSaved && savedRun)}
        entry={askEntries[link.id] ?? null}
        accessCode={accessCodeValue ?? getAccessCode()}
        onAccessCodeChange={handleAccessCodeChange}
        onAsk={handleAsk}
      />
    );
  }

  const accessCodeField = showAccessCodeBox ? (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-page p-4">
      <label
        htmlFor="ripple-access-code"
        className="text-[14px] font-semibold leading-5 text-ink"
      >
        Access code
      </label>
      <input
        ref={accessCodeInputRef}
        id="ripple-access-code"
        name="accessCode"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={accessCodeValue ?? getAccessCode()}
        onChange={(e) => handleAccessCodeChange(e.target.value)}
        placeholder="Enter access code"
        aria-invalid={isAccessRefusal}
        aria-describedby={
          isAccessRefusal
            ? "ripple-access-code-error ripple-access-code-hint"
            : "ripple-access-code-hint"
        }
        className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet"
      />
      {isAccessRefusal && error ? (
        <p
          id="ripple-access-code-error"
          role="alert"
          className="text-[14px] font-medium leading-5 text-caution"
        >
          {error}
        </p>
      ) : null}
      <p
        id="ripple-access-code-hint"
        className="text-[14px] leading-5 text-quiet"
      >
        Kept only until you close this tab.
      </p>
    </div>
  ) : null;

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1264px] flex-wrap items-center justify-between gap-2 px-3 py-4">
          <div className="flex flex-wrap items-center gap-2 sm:gap-4">
            <span className="text-[18px] font-semibold tracking-tight text-ink">
              Ripple
            </span>
            {savedLabel ? (
              <span className="rounded-lg border border-accent bg-accent/5 px-2 py-1 text-[14px] font-semibold leading-5 text-accent">
                {savedLabel}
              </span>
            ) : isPractice ? (
              <span className="rounded-lg border border-caution bg-card px-2 py-1 text-[14px] font-medium leading-5 text-caution">
                Practice data
              </span>
            ) : null}
            {!showForm && activeRequest ? (
              <span className="hidden text-[14px] leading-5 text-quiet min-[900px]:inline">
                {activeRequest.event}, for {activeRequest.businessType} in{" "}
                {activeRequest.city}
              </span>
            ) : null}
          </div>

          {!showForm ? (
            <button
              type="button"
              onClick={handleNewEvent}
              className="min-h-[44px] cursor-pointer rounded-lg border border-line bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page"
            >
              {isShowingSaved ? "Try your own event" : "New event"}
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

            {isInvalidRefusal && error ? (
              <div
                role="alert"
                className="mx-auto w-full max-w-2xl rounded-lg border border-caution bg-card p-4 text-[14px] font-medium leading-5 text-caution"
              >
                {error}
              </div>
            ) : null}

            {isNotConfiguredRefusal && error ? (
              <div
                role="alert"
                className="mx-auto flex w-full max-w-2xl flex-col gap-2 rounded-lg border border-caution bg-card p-4 text-[14px] font-medium leading-5 text-caution"
              >
                <p>{error}</p>
                {canOpenSaved ? (
                  <div>
                    <button
                      type="button"
                      onClick={handleOpenSaved}
                      className="min-h-[44px] cursor-pointer rounded-lg border border-field bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page"
                    >
                      Open the saved example
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <EventForm
              key={formKey}
              onSubmit={handleStart}
              onOpenSaved={canOpenSaved ? handleOpenSaved : undefined}
              initialValue={lastRequest ?? undefined}
              beforeSubmit={accessCodeField}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <section
              aria-label="Run summary and status"
              className="flex flex-col gap-4 rounded-lg border border-line bg-card p-4 sm:p-6"
            >
              {activeRequest ? (
                <h1 className="break-words text-[18px] font-semibold leading-7 text-ink min-[900px]:sr-only">
                  {activeRequest.event}, for {activeRequest.businessType} in{" "}
                  {activeRequest.city}
                </h1>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <RunStatus
                    phase={effectivePhase}
                    run={activeRun}
                    error={isShowingSaved ? null : error}
                    onStop={isShowingSaved ? undefined : cancel}
                    onRetry={
                      !isShowingSaved && lastRequest ? handleRetry : undefined
                    }
                    onOpenSaved={
                      !isShowingSaved && canOpenSaved
                        ? handleOpenSaved
                        : undefined
                    }
                  />
                </div>

                {canDownloadRun && run ? (
                  <button
                    type="button"
                    onClick={() => triggerRunDownload(run)}
                    className="min-h-[44px] cursor-pointer rounded-lg border border-field bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page"
                  >
                    Download this run
                  </button>
                ) : null}
              </div>

              {activeRun?.summary ? (
                <ReportList
                  summary={activeRun.summary}
                  summarySourceIds={activeRun.summarySourceIds}
                  sources={activeRun.sources}
                />
              ) : null}

              {activeRun && activeRun.notices.length > 0 ? (
                <NoticeList notices={activeRun.notices} />
              ) : null}
            </section>

            {/* Below 900 px: phone link list with inline evidence accordions */}
            <div className="min-[900px]:hidden">
              <LinkList
                nodes={activeRun?.nodes ?? []}
                links={activeRun?.links ?? []}
                sources={activeRun?.sources ?? []}
                runStartedAt={activeRun?.startedAt}
                isDone={effectivePhase === "done"}
                selectedLinkId={activeLinkId}
                onSelectLink={(id) => handleSelectLink(id, false)}
                onCloseLink={() => handleCloseLink(false)}
                renderFooterSlot={renderAskSlot}
              />
            </div>

            {/* 900–1263 px: map full width with panel below; 1264 px+: side by side */}
            <div
              onKeyDown={(e) => {
                if (e.key === "Escape" && activeLinkId) {
                  handleCloseLink(true);
                }
              }}
              className="hidden gap-4 min-[900px]:grid min-[900px]:grid-cols-1 min-[1264px]:grid-cols-[minmax(0,1fr)_336px] min-[1264px]:items-start"
            >
              <div
                ref={mapWrapperRef}
                className="min-w-0 min-[1264px]:sticky min-[1264px]:top-24"
              >
                <RippleMap
                  nodes={activeRun?.nodes ?? []}
                  links={activeRun?.links ?? []}
                  selectedLinkId={activeLinkId}
                  onSelectLink={(id) => handleSelectLink(id, false)}
                />
              </div>

              <div ref={evidenceContainerRef} className="min-w-0">
                <EvidencePanel
                  link={activeLink}
                  fromLabel={activeFromLabel}
                  toLabel={activeToLabel}
                  sources={activeRun?.sources ?? []}
                  runStartedAt={activeRun?.startedAt}
                  isDone={effectivePhase === "done"}
                  footerSlot={activeLink ? renderAskSlot(activeLink) : undefined}
                />
              </div>
            </div>

            {showActionsSection ? (
              <ActionList
                actions={activeRun?.actions ?? []}
                links={activeRun?.links ?? []}
                nodes={activeRun?.nodes ?? []}
                isDone={effectivePhase === "done"}
                isCancelled={effectivePhase === "cancelled"}
                onSelectLink={(id) => handleSelectLink(id, true)}
              />
            ) : null}

            <CompanyCards
              companies={activeRun?.companies ?? []}
              sources={activeRun?.sources ?? []}
              isRunning={effectivePhase === "running"}
            />

            {activeRequest ? (
              <WhatIf
                key={calculatorSession}
                initialPurchases={activeRequest.purchases}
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
