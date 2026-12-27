"use client";

import { useId, useRef, useState } from "react";
import { getSafeWebUrl } from "@/components/evidence-panel";
import { WHERE_TO_FIND_CODE } from "@/lib/client/access-code";
import { MAX_INPUT_LENGTH, askRequestSchema } from "@/lib/ripple/schema";
import type { AskAnswer, AskRequest } from "@/lib/ripple/types";

export const EXAMPLE_QUESTIONS = [
  "Has this changed recently?",
  "What could offset this cost?",
] as const;

export interface AskEntry {
  status: "loading" | "answered" | "error";
  question: string;
  answer?: AskAnswer;
  error?: string;
  needsAccessCode?: boolean;
}

export interface AskLinkProps {
  linkId: string;
  claim: string;
  event: string;
  city: string;
  isSavedExample: boolean;
  entry: AskEntry | null;
  accessCode: string;
  onAccessCodeChange: (code: string) => void;
  onAsk: (linkId: string, request: AskRequest, question: string) => void;
}

export function AskLink({
  linkId,
  claim,
  event,
  city,
  isSavedExample,
  entry,
  accessCode,
  onAccessCodeChange,
  onAsk,
}: AskLinkProps) {
  const reactId = useId();
  const inputId = `${reactId}-ask-input`;
  const errorId = `${reactId}-ask-error`;
  const hintId = `${reactId}-ask-hint`;
  const codeId = `${reactId}-ask-code`;

  const [question, setQuestion] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const lastSubmittedRef = useRef(false);

  const isLoading = entry?.status === "loading";

  function submitText(raw: string) {
    if (isLoading || lastSubmittedRef.current) return;

    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      setValidationError("Enter a question.");
      return;
    }
    if (trimmed.length > MAX_INPUT_LENGTH) {
      setValidationError(
        `Keep your question to ${MAX_INPUT_LENGTH} characters or fewer (currently ${trimmed.length}).`,
      );
      return;
    }

    const parsed = askRequestSchema.safeParse({
      question: trimmed,
      claim: claim.slice(0, MAX_INPUT_LENGTH),
      event: event.slice(0, MAX_INPUT_LENGTH),
      city: city.slice(0, MAX_INPUT_LENGTH),
    });

    if (!parsed.success) {
      setValidationError(
        `Keep your question to ${MAX_INPUT_LENGTH} characters or fewer.`,
      );
      return;
    }

    setValidationError(null);
    lastSubmittedRef.current = true;
    onAsk(linkId, parsed.data, trimmed);
    queueMicrotask(() => {
      lastSubmittedRef.current = false;
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submitText(question);
  }

  const describedBy = [hintId, validationError ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <section aria-labelledby={`${reactId}-ask-heading`} className="flex min-w-0 flex-col gap-4">
      <div>
        <h3 id={`${reactId}-ask-heading`} className="text-[20px] font-extrabold leading-7 tracking-tight">
          Ask about this link
        </h3>
        <p id={hintId} className="mt-0.5 text-[16px] leading-6 text-quiet">
          {isSavedExample
            ? "Asking sends a live question and needs the access code."
            : "Answers come from public web sources and never change the link score."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {EXAMPLE_QUESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={isLoading}
            onClick={() => {
              setQuestion(sample);
              submitText(sample);
            }}
            className="min-h-[44px] cursor-pointer rounded-full border-2 border-line px-4 pb-1.5 pt-2 text-left text-[16px] font-semibold leading-5 text-accent transition-colors hover:border-accent hover:bg-sky disabled:opacity-60"
          >
            {sample}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
        <label htmlFor={inputId} className="sr-only">
          Question about this link
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={inputId}
            type="text"
            value={question}
            disabled={isLoading}
            onChange={(e) => {
              setQuestion(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="Your question, up to 200 characters"
            aria-invalid={Boolean(validationError)}
            aria-describedby={describedBy}
            className="field min-w-0 flex-1"
          />
          <button type="submit" disabled={isLoading} className="btn btn-blue shrink-0 self-start">
            {isLoading ? "Asking…" : "Ask"}
          </button>
        </div>

        {validationError ? (
          <p id={errorId} role="alert" className="text-[16px] font-semibold leading-6 text-caution">
            {validationError}
          </p>
        ) : null}

        {entry?.needsAccessCode ? (
          <div className="flex max-w-sm flex-col gap-1.5">
            <label htmlFor={codeId} className="font-bold">
              Access code
            </label>
            <input
              id={codeId}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={accessCode}
              onChange={(e) => onAccessCodeChange(e.target.value)}
              placeholder="Enter access code"
              aria-describedby={`${codeId}-hint`}
              className="field"
            />
            <p id={`${codeId}-hint`} className="text-[16px] font-bold leading-6">
              {WHERE_TO_FIND_CODE}
            </p>
          </div>
        ) : null}
      </form>

      {entry?.status === "error" && entry.error ? (
        <p
          role="alert"
          className="rounded-xl border-2 border-caution/40 p-4 text-[16px] font-semibold leading-6 text-caution"
        >
          {entry.error}
        </p>
      ) : null}

      {entry?.status === "answered" && entry.answer ? (
        <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-page p-5">
          <p className="break-words text-[16px] font-bold leading-6">Q: {entry.question}</p>

          {entry.answer.sources.length === 0 ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[16px] leading-6 text-quiet">
              <span className="sign bg-caution px-2.5 py-0.5 text-[15px]">Unsourced</span>
              <span>Treat this as a starting point, not a fact.</span>
            </p>
          ) : null}

          <p className="break-words whitespace-pre-wrap">{entry.answer.text}</p>

          {entry.answer.sources.length > 0 ? (
            <ul className="flex flex-col gap-3 border-t border-line pt-3 text-[16px] leading-6">
              {entry.answer.sources.map((src, idx) => {
                const safeUrl = getSafeWebUrl(src.url);
                return (
                  <li key={`${src.url}-${idx}`} className="min-w-0">
                    {safeUrl ? (
                      <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                        {src.title || safeUrl}
                      </a>
                    ) : (
                      <span className="break-words">{src.title || "Source link unavailable"}</span>
                    )}
                    {src.excerpt ? <p className="break-words text-quiet">{src.excerpt}</p> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}

          <p className="text-[16px] leading-6 text-quiet">Answer by You.com, not checked by Ripple.</p>
        </div>
      ) : null}
    </section>
  );
}
