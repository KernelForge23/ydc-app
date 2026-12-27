"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ActionList } from "@/components/action-list";
import { AskLink, type AskEntry } from "@/components/ask-link";
import { CompanyCards } from "@/components/company-cards";
import { EventForm } from "@/components/event-form";
import { EvidencePanel } from "@/components/evidence-panel";
import { HowItWorks } from "@/components/how-it-works";
import { AlertIcon, ArrowIcon } from "@/components/icons";
import { LinkBoard } from "@/components/link-board";
import { LinkList } from "@/components/link-list";
import { NoticeList } from "@/components/notice-list";
import { ReportList } from "@/components/report-list";
import { RippleMap } from "@/components/ripple-map";
import { RouteTeaser } from "@/components/route-teaser";
import { RunProgress } from "@/components/run-progress";
import { FAILURE_MESSAGES, RunStatus, classifyRunFailure } from "@/components/run-status";
import { SectionNav } from "@/components/section-nav";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { WhatIf } from "@/components/what-if";
import { getAccessCode, setAccessCode } from "@/lib/client/access-code";
import { formatSavedRunDate, triggerRunDownload } from "@/lib/client/saved-run";
import {
  ACCESS_CODE_HEADER,
  useRippleRun,
  type UseRippleRunOptions,
} from "@/lib/client/use-ripple-run";
import { askAnswerSchema } from "@/lib/ripple/schema";
import type { AskRequest, RippleLink, RippleRequest, RippleRun } from "@/lib/ripple/types";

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

/** A new page starts at its top, at once and without a long scroll. */
function goToTop() {
  document.documentElement.scrollTo?.({ top: 0, behavior: "instant" });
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
      message: bodyMessage ?? "Check your question and try again (up to 200 characters).",
    };
  }

  return {
    needsAccessCode: false,
    message: bodyMessage ?? "We couldn't get an answer. Please try again in a minute.",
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
  const [userSelectedLinkId, setUserSelectedLinkId] = useState<string | null>(null);
  const [hasUserSelected, setHasUserSelected] = useState(false);
  const [isShowingSaved, setIsShowingSaved] = useState(false);
  const [accessCodeValue, setAccessCodeValue] = useState<string | null>(null);
  const [codeBoxKeptOpen, setCodeBoxKeptOpen] = useState(false);
  const [askEntries, setAskEntries] = useState<Record<string, AskEntry>>({});
  const [calculatorSession, setCalculatorSession] = useState(0);
  const mapSectionRef = useRef<HTMLElement>(null);
  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const routeHeadingRef = useRef<HTMLHeadingElement>(null);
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
  const activeRequest = isShowingSaved && savedRun ? savedRun.request : lastRequest;

  const isTooLittleNews =
    !isShowingSaved &&
    (phase === "failed" || phase === "refused") &&
    classifyRunFailure(error) === "too_little_news";
  const isAccessRefusal = !isShowingSaved && phase === "refused" && refusalKind === "access_code";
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

  // The button that opened the route is gone, so the focus moves to the route's heading.
  useEffect(() => {
    if (!showForm) routeHeadingRef.current?.focus({ preventScroll: true });
  }, [showForm]);

  function resolveCurrentCode(): string {
    return accessCodeValue !== null ? accessCodeValue : getAccessCode();
  }

  function handleAccessCodeChange(code: string) {
    setAccessCodeValue(code);
    setAccessCode(code);
  }

  function handleAsk(targetLinkId: string, request: AskRequest, question: string) {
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

    const isStale = () => mySession !== askSessionRef.current || controller.signal.aborted;

    void (async () => {
      try {
        let response: Response;
        if (askFetcherRef.current) {
          response = await askFetcherRef.current(request, controller.signal, code);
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
    goToTop();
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

  function handleOpenSaved(linkId?: string) {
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
    setUserSelectedLinkId(linkId ?? null);
    setHasUserSelected(linkId !== undefined);
    setIsShowingSaved(true);
    goToTop();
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
    goToTop();
  }

  function handleSelectLink(linkId: string, scrollToPanel = false) {
    setHasUserSelected(true);
    setUserSelectedLinkId(linkId);
    if (scrollToPanel) {
      const isPhone =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 1023px)").matches;
      const target = isPhone
        ? document.querySelector<HTMLElement>(`[data-link-list-btn="${linkId}"]`)
        : mapSectionRef.current;
      if (typeof target?.scrollIntoView === "function") {
        target.scrollIntoView({
          // Without a behavior, the page's own setting counts, also for reduced motion.
          block: isPhone ? "center" : "start",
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
    return activeRun.nodes.find((node) => node.id === activeLink.from)?.label ?? "";
  }, [activeRun, activeLink]);

  const activeToLabel = useMemo(() => {
    if (!activeRun || !activeLink) return "";
    return activeRun.nodes.find((node) => node.id === activeLink.to)?.label ?? "";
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
    isTooLittleNews || isAccessRefusal || isInvalidRefusal || isNotConfiguredRefusal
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
    <div className="flex max-w-md flex-col gap-1.5 rounded-xl bg-sky p-5">
      <label htmlFor="ripple-access-code" className="font-bold">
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
        className="field"
      />
      {isAccessRefusal && error ? (
        <p
          id="ripple-access-code-error"
          role="alert"
          className="text-[16px] font-semibold leading-6 text-caution"
        >
          {error}
        </p>
      ) : null}
      <p id="ripple-access-code-hint" className="text-[16px] leading-6 text-quiet">
        Kept only until you close this tab.
      </p>
    </div>
  ) : null;

  const formMessage = isTooLittleNews
    ? FAILURE_MESSAGES.too_little_news
    : isInvalidRefusal || isNotConfiguredRefusal
      ? error
      : null;

  if (showForm) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader
          isStart
          isSaved={false}
          onOpenSaved={canOpenSaved ? () => handleOpenSaved() : undefined}
          onNewEvent={handleNewEvent}
        />
        <main>
          <EventForm
            key={formKey}
            onSubmit={handleStart}
            onOpenSaved={canOpenSaved ? () => handleOpenSaved() : undefined}
            initialValue={lastRequest ?? undefined}
            message={
              formMessage ? (
                <div
                  role="alert"
                  className="flex items-start gap-4 rounded-xl bg-caution/10 p-4 sm:p-5"
                >
                  <AlertIcon className="mt-0.5 h-6 w-6 text-caution" />
                  <p className="font-semibold">{formMessage}</p>
                </div>
              ) : null
            }
            beforeSubmit={accessCodeField}
          />
          {savedRun ? (
            <RouteTeaser run={savedRun} onOpen={handleOpenSaved} />
          ) : (
            <div className="h-16" />
          )}
          <HowItWorks />
        </main>
        <SiteFooter />
      </div>
    );
  }

  const isStopped = effectivePhase !== "running" && effectivePhase !== "done";
  // After a failure there may be no map at all, and then the page must not promise one.
  const hasMap = effectivePhase === "running" || Boolean(activeRun?.nodes.length);
  const hasCompanies = effectivePhase === "running" || Boolean(activeRun?.companies.length);
  const hasWhatIf = Boolean(activeRequest) && (hasMap || effectivePhase === "done");
  const sections = [
    ...(hasMap ? [{ id: "map", label: "Map" }] : []),
    ...(showActionsSection ? [{ id: "actions", label: "What to do" }] : []),
    ...(hasCompanies ? [{ id: "companies", label: "Companies" }] : []),
    ...(hasWhatIf ? [{ id: "what-if", label: "What-if" }] : []),
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader isStart={false} isSaved={isShowingSaved} onNewEvent={handleNewEvent} />

      <main>
        <div className="on-blue -mt-px bg-accent pb-24 pt-8 text-card sm:pt-12">
          <div className="shell">
            {savedLabel || isPractice ? (
              <p className="mb-4 inline-block rounded-md bg-signal px-3 pb-1 pt-1.5 text-[16px] font-bold leading-5 text-ink">
                {savedLabel ?? "Practice data"}
              </p>
            ) : null}
            {activeRequest ? (
              <h1
                ref={routeHeadingRef}
                tabIndex={-1}
                className="max-w-[26ch] break-words text-[clamp(30px,4.4vw,50px)] font-extrabold leading-[1.06] tracking-[-0.025em] text-balance outline-none"
              >
                {activeRequest.event}
                <span className="sr-only">, for </span>
                <span className="mt-3 flex items-center gap-3 text-[20px] font-bold leading-7 tracking-normal text-card/90 sm:text-[23px]">
                  <ArrowIcon className="h-6 w-6 text-signal" />
                  <span className="min-w-0 pt-1">
                    {activeRequest.businessType} in {activeRequest.city}
                  </span>
                </span>
              </h1>
            ) : null}
          </div>
        </div>

        <div className="shell relative -mt-14">
          <section
            aria-label="Run summary and status"
            className="flex flex-col gap-6 rounded-2xl bg-card p-5 shadow-[0_24px_60px_-28px_rgb(13_27_62/0.45)] sm:p-8"
          >
            <RunStatus
              phase={effectivePhase}
              run={activeRun}
              error={isShowingSaved ? null : error}
              onStop={isShowingSaved ? undefined : cancel}
              onRetry={!isShowingSaved && lastRequest ? handleRetry : undefined}
              onOpenSaved={!isShowingSaved && canOpenSaved ? () => handleOpenSaved() : undefined}
            />

            {!isShowingSaved && (phase === "running" || phase === "done") ? (
              <RunProgress phase={phase} run={run} />
            ) : null}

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

            {canDownloadRun && run ? (
              <button
                type="button"
                onClick={() => triggerRunDownload(run)}
                className="btn btn-line self-start"
              >
                Download this run
              </button>
            ) : null}
          </section>
        </div>

        <div className="mt-8">
          {sections.length > 0 ? <SectionNav sections={sections} /> : null}

          <div className="shell flex flex-col gap-16 pb-20 pt-10 lg:gap-24 lg:pb-28 lg:pt-14">
            {hasMap ? (
              <section
                id="map"
                ref={mapSectionRef}
                aria-labelledby="map-heading"
                className="scroll-mt-36"
                onKeyDown={(e) => {
                  if (e.key === "Escape" && activeLinkId) handleCloseLink(true);
                }}
              >
                <h2 id="map-heading" className="title">
                  The route to your costs
                </h2>
                <p className="mt-2 max-w-[62ch] text-quiet">
                  Select any link to open its evidence.
                  {effectivePhase === "done" ? (
                    <span className="hidden lg:inline">
                      {" "}
                      The train runs only along links that have some.
                    </span>
                  ) : null}
                </p>

                {/* Narrow screens: one vertical line, with the evidence in place. */}
                <div className="mt-6 lg:hidden">
                  <LinkList
                    nodes={activeRun?.nodes ?? []}
                    links={activeRun?.links ?? []}
                    sources={activeRun?.sources ?? []}
                    runStartedAt={activeRun?.startedAt}
                    isDone={effectivePhase === "done"}
                    isStopped={isStopped}
                    selectedLinkId={activeLinkId}
                    onSelectLink={(id) => handleSelectLink(id, false)}
                    onCloseLink={() => handleCloseLink(false)}
                    renderFooterSlot={renderAskSlot}
                  />
                </div>

                {/* Wide screens: the map, then the board and the evidence side by side. */}
                <div className="mt-6 hidden lg:block">
                  <div ref={mapWrapperRef} className="panel p-6">
                    <RippleMap
                      key={activeRun?.id}
                      nodes={activeRun?.nodes ?? []}
                      links={activeRun?.links ?? []}
                      selectedLinkId={activeLinkId}
                      onSelectLink={(id) => handleSelectLink(id, false)}
                      isComplete={effectivePhase === "done"}
                      isStopped={isStopped}
                      drawInOrder={isShowingSaved}
                    />
                  </div>

                  {activeRun && activeRun.links.length > 0 ? (
                    <div className="mt-6 grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-6">
                      <div className="sticky top-36">
                        <LinkBoard
                          nodes={activeRun?.nodes ?? []}
                          links={activeRun?.links ?? []}
                          selectedLinkId={activeLinkId}
                          onSelectLink={(id) => handleSelectLink(id, false)}
                          isStopped={isStopped}
                        />
                      </div>
                      <EvidencePanel
                        link={activeLink}
                        fromLabel={activeFromLabel}
                        toLabel={activeToLabel}
                        sources={activeRun?.sources ?? []}
                        runStartedAt={activeRun?.startedAt}
                        isDone={effectivePhase === "done"}
                        isStopped={isStopped}
                        footerSlot={activeLink ? renderAskSlot(activeLink) : undefined}
                      />
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}

            {showActionsSection ? (
              <div id="actions" className="scroll-mt-36">
                <ActionList
                  actions={activeRun?.actions ?? []}
                  links={activeRun?.links ?? []}
                  nodes={activeRun?.nodes ?? []}
                  isDone={effectivePhase === "done"}
                  isCancelled={effectivePhase === "cancelled"}
                  onSelectLink={(id) => handleSelectLink(id, true)}
                />
              </div>
            ) : null}

            {hasCompanies ? (
              <div id="companies" className="scroll-mt-36">
                <CompanyCards
                  companies={activeRun?.companies ?? []}
                  sources={activeRun?.sources ?? []}
                  isRunning={effectivePhase === "running"}
                />
              </div>
            ) : null}

            {activeRequest && hasWhatIf ? (
              <div id="what-if" className="scroll-mt-36">
                <WhatIf key={calculatorSession} initialPurchases={activeRequest.purchases} />
              </div>
            ) : null}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
