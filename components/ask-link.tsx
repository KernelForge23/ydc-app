"use client";

import { useId, useRef, useState } from "react";
import { getSafeWebUrl } from "@/components/evidence-panel";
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
    <section
      aria-labelledby={`${reactId}-ask-heading`}
      className="flex min-w-0 flex-col gap-2"
    >
      <h3
        id={`${reactId}-ask-heading`}
        className="text-[14px] font-semibold leading-5 text-ink"
      >
        Ask about this link
      </h3>

      <p id={hintId} className="text-[14px] leading-5 text-quiet">
        {isSavedExample
          ? "Asking sends a live question and needs the access code."
          : "Answers come from public web sources and never change the link score."}
      </p>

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
            className="min-h-[44px] cursor-pointer rounded-lg border border-line bg-page px-2 py-1 text-left text-[14px] font-medium leading-5 text-accent hover:border-accent disabled:opacity-60 min-[900px]:min-h-[36px]"
          >
            {sample}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-2">
        <label htmlFor={inputId} className="sr-only">
          Question about this link
        </label>
        <input
          id={inputId}
          type="text"
          value={question}
          disabled={isLoading}
          onChange={(e) => {
            setQuestion(e.target.value);
            if (validationError) setValidationError(null);
          }}
          placeholder="Ask a question (up to 200 characters)"
          aria-invalid={Boolean(validationError)}
          aria-describedby={describedBy}
          className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet disabled:opacity-60"
        />

        {validationError ? (
          <p
            id={errorId}
            role="alert"
            className="text-[14px] font-medium leading-5 text-caution"
          >
            {validationError}
          </p>
        ) : null}

        {entry?.needsAccessCode ? (
          <div className="flex flex-col gap-1">
            <label
              htmlFor={codeId}
              className="text-[14px] font-medium leading-5 text-ink"
            >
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
              className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet"
            />
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isLoading}
          className="min-h-[44px] self-start cursor-pointer rounded-lg bg-accent px-4 py-2 text-[14px] font-semibold text-card hover:opacity-95 disabled:opacity-60"
        >
          {isLoading ? "Asking…" : "Ask"}
        </button>
      </form>

      {entry?.status === "error" && entry.error ? (
        <p
          role="alert"
          className="rounded-lg border border-caution bg-page p-4 text-[14px] font-medium leading-5 text-caution"
        >
          {entry.error}
        </p>
      ) : null}

      {entry?.status === "answered" && entry.answer ? (
        <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-page p-4">
          <p className="break-words text-[14px] font-medium leading-5 text-quiet">
            Q: {entry.question}
          </p>

          {entry.answer.sources.length === 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-caution bg-card px-2 py-0.5 text-[14px] font-semibold leading-5 text-caution">
                Unsourced
              </span>
              <span className="text-[14px] leading-5 text-quiet">
                Treat this as a starting point, not a fact.
              </span>
            </div>
          ) : null}

          <p className="break-words whitespace-pre-wrap text-[14px] leading-5 text-ink">
            {entry.answer.text}
          </p>

          {entry.answer.sources.length > 0 ? (
            <ul className="flex flex-col gap-2 border-t border-line pt-2 text-[14px] leading-5">
              {entry.answer.sources.map((src, idx) => {
                const safeUrl = getSafeWebUrl(src.url);
                return (
                  <li key={`${src.url}-${idx}`} className="min-w-0">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-words font-medium text-accent underline underline-offset-2 hover:opacity-85"
                      >
                        {src.title || safeUrl}
                      </a>
                    ) : (
                      <span className="break-words text-ink">
                        {src.title || "Source link unavailable"}
                      </span>
                    )}
                    {src.excerpt ? (
                      <p className="break-words text-quiet">{src.excerpt}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
