"use client";

import { useRef, useState } from "react";
import { ArrowIcon, CrossIcon } from "@/components/icons";
import { BAKERY_EXAMPLE_REQUEST } from "@/lib/client/bakery-example";
import { EXAMPLE_EVENTS } from "@/lib/client/example-events";
import {
  MAX_INPUT_LENGTH,
  MAX_PURCHASES,
  rippleRequestSchema,
} from "@/lib/ripple/schema";
import type { RippleRequest } from "@/lib/ripple/types";

type FieldName = "event" | "businessType" | "city" | "purchases";

type FieldErrors = Partial<Record<FieldName, string>>;

export interface EventFormProps {
  onSubmit: (request: RippleRequest) => void;
  /** Optional handler for the saved example button. */
  onOpenSaved?: () => void;
  /** Optional initial values (e.g. when returning to the form after a failure). */
  initialValue?: Partial<RippleRequest>;
  /** A message about the last try, shown at the top of the form. */
  message?: React.ReactNode;
  /** Extra content right above the main button, such as the access code. */
  beforeSubmit?: React.ReactNode;
  disabled?: boolean;
}

function normalizeForDuplicateCheck(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function messageForTextIssue(label: string, raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return `Enter ${label}.`;
  }
  if (trimmed.length > MAX_INPUT_LENGTH) {
    return `Keep ${label} to ${MAX_INPUT_LENGTH} characters or fewer (currently ${trimmed.length}).`;
  }
  return `Check ${label}.`;
}

export function EventForm({
  onSubmit,
  onOpenSaved,
  initialValue,
  message,
  beforeSubmit,
  disabled = false,
}: EventFormProps) {
  const [event, setEvent] = useState(initialValue?.event ?? "");
  const [businessType, setBusinessType] = useState(
    initialValue?.businessType ?? "",
  );
  const [city, setCity] = useState(initialValue?.city ?? "");
  const [purchases, setPurchases] = useState<string[]>(
    () => initialValue?.purchases?.slice(0, MAX_PURCHASES) ?? [],
  );
  const [purchaseDraft, setPurchaseDraft] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);

  const eventRef = useRef<HTMLInputElement>(null);
  const businessTypeRef = useRef<HTMLInputElement>(null);
  const cityRef = useRef<HTMLInputElement>(null);
  const purchaseRef = useRef<HTMLInputElement>(null);
  const submittedRef = useRef(false);

  function clearFieldError(field: FieldName) {
    submittedRef.current = false;
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function focusFirstError(nextErrors: FieldErrors) {
    if (nextErrors.event) {
      eventRef.current?.focus();
    } else if (nextErrors.businessType) {
      businessTypeRef.current?.focus();
    } else if (nextErrors.city) {
      cityRef.current?.focus();
    } else if (nextErrors.purchases) {
      purchaseRef.current?.focus();
    }
  }

  function tryAddPurchase(
    raw: string,
    current: string[],
  ): { nextPurchases: string[]; added: boolean; error?: string; notice?: string } {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { nextPurchases: current, added: false };
    }
    if (trimmed.length > MAX_INPUT_LENGTH) {
      return {
        nextPurchases: current,
        added: false,
        error: `Keep each purchase to ${MAX_INPUT_LENGTH} characters or fewer (currently ${trimmed.length}).`,
      };
    }

    const candidateKey = normalizeForDuplicateCheck(trimmed);
    const isDuplicate = current.some(
      (item) => normalizeForDuplicateCheck(item) === candidateKey,
    );
    if (isDuplicate) {
      return {
        nextPurchases: current,
        added: false,
        notice: "That purchase is already in your list.",
      };
    }

    if (current.length >= MAX_PURCHASES) {
      return {
        nextPurchases: current,
        added: false,
        error: `You can add up to ${MAX_PURCHASES} purchases. Remove one to add another.`,
      };
    }

    return {
      nextPurchases: [...current, trimmed],
      added: true,
    };
  }

  function handleAddPurchase() {
    if (disabled) return;
    submittedRef.current = false;
    const result = tryAddPurchase(purchaseDraft, purchases);

    if (result.error) {
      setPurchaseNotice(null);
      setErrors((prev) => ({ ...prev, purchases: result.error }));
      purchaseRef.current?.focus();
      return;
    }

    if (result.notice) {
      setErrors((prev) => {
        if (!prev.purchases) return prev;
        const next = { ...prev };
        delete next.purchases;
        return next;
      });
      setPurchaseNotice(result.notice);
      setPurchaseDraft("");
      return;
    }

    setErrors((prev) => {
      if (!prev.purchases) return prev;
      const next = { ...prev };
      delete next.purchases;
      return next;
    });
    setPurchaseNotice(null);

    if (result.added) {
      setPurchases(result.nextPurchases);
    }
    setPurchaseDraft("");
    purchaseRef.current?.focus();
  }

  function handleRemovePurchase(indexToRemove: number) {
    if (disabled) return;
    submittedRef.current = false;
    setPurchases((prev) => prev.filter((_, index) => index !== indexToRemove));
    setErrors((prev) => {
      if (!prev.purchases) return prev;
      const next = { ...prev };
      delete next.purchases;
      return next;
    });
    setPurchaseNotice(null);
    purchaseRef.current?.focus();
  }

  /** Fills in the form and sends nothing, so the user can still change it. */
  function handleUseExample(example: RippleRequest) {
    if (disabled) return;
    submittedRef.current = false;
    setEvent(example.event);
    setBusinessType(example.businessType);
    setCity(example.city);
    setPurchases([...example.purchases]);
    setPurchaseDraft("");
    setErrors({});
    setPurchaseNotice(null);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (disabled || submittedRef.current) return;

    const nextErrors: FieldErrors = {};
    let nextPurchases = purchases;
    let shouldClearDraft = false;

    const trimmedDraft = purchaseDraft.trim();
    if (trimmedDraft.length > 0) {
      const result = tryAddPurchase(purchaseDraft, purchases);
      if (result.error) {
        nextErrors.purchases = result.error;
      } else {
        nextPurchases = result.nextPurchases;
        shouldClearDraft = true;
      }
    }

    const parsed = rippleRequestSchema.safeParse({
      event,
      businessType,
      city,
      purchases: nextPurchases,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "event" && !nextErrors.event) {
          nextErrors.event = messageForTextIssue("the news event", event);
        } else if (key === "businessType" && !nextErrors.businessType) {
          nextErrors.businessType = messageForTextIssue(
            "your type of business",
            businessType,
          );
        } else if (key === "city" && !nextErrors.city) {
          nextErrors.city = messageForTextIssue("your city", city);
        } else if (key === "purchases" && !nextErrors.purchases) {
          nextErrors.purchases = `Check your purchases (up to ${MAX_PURCHASES}, each up to ${MAX_INPUT_LENGTH} characters).`;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setErrors(nextErrors);
      setPurchaseNotice(null);
      focusFirstError(nextErrors);
      return;
    }

    if (shouldClearDraft) {
      setPurchases(nextPurchases);
      setPurchaseDraft("");
    }
    setErrors({});
    setPurchaseNotice(null);
    submittedRef.current = true;
    onSubmit(parsed.data);
  }

  const purchaseDescribedBy = [
    "ripple-purchase-hint",
    errors.purchases ? "ripple-purchase-error" : null,
    !errors.purchases && purchaseNotice ? "ripple-purchase-notice" : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section aria-labelledby="ripple-start-heading">
      <div className="on-blue relative -mt-px overflow-hidden bg-accent pb-28 text-card sm:pb-32">
        <HeroLines />
        <div className="shell relative pt-10 sm:pt-16">
          <h1
            id="ripple-start-heading"
            className="max-w-[17ch] text-[clamp(38px,6vw,68px)] font-extrabold leading-[1.02] tracking-[-0.03em] text-balance"
          >
            Find the route from the news to your business
          </h1>
          <p className="mt-5 max-w-[48ch] text-[19px] leading-7 text-card/90 sm:text-[21px] sm:leading-8">
            Ripple shows how an event may reach the things you buy, and the quote behind each step.
          </p>
        </div>
      </div>

      <div className="shell relative -mt-20 sm:-mt-24">
        <form
          id="plan"
          onSubmit={handleSubmit}
          noValidate
          className="flex scroll-mt-24 flex-col gap-6 rounded-2xl bg-card p-5 shadow-[0_24px_60px_-28px_rgb(13_27_62/0.55)] sm:p-8"
        >
          {message}

          <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr_1fr]">
            <TextField
              id="ripple-event"
              name="event"
              label="News event"
              placeholder="e.g. Shipping disruption in the Strait of Hormuz"
              inputRef={eventRef}
              value={event}
              error={errors.event}
              disabled={disabled}
              onChange={(value) => {
                setEvent(value);
                clearFieldError("event");
              }}
            />
            <TextField
              id="ripple-business-type"
              name="businessType"
              label="Type of business"
              placeholder="e.g. Bakery"
              inputRef={businessTypeRef}
              value={businessType}
              error={errors.businessType}
              disabled={disabled}
              onChange={(value) => {
                setBusinessType(value);
                clearFieldError("businessType");
              }}
            />
            <TextField
              id="ripple-city"
              name="city"
              label="City"
              placeholder="e.g. Pune"
              inputRef={cityRef}
              value={city}
              error={errors.city}
              disabled={disabled}
              onChange={(value) => {
                setCity(value);
                clearFieldError("city");
              }}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="ripple-purchase" className="font-bold">
              Main purchases (optional)
            </label>
            <p id="ripple-purchase-hint" className="text-[16px] leading-6 text-quiet">
              Add up to {MAX_PURCHASES} things you buy regularly. Press Enter or select Add after
              each one. ({purchases.length} of {MAX_PURCHASES} added)
            </p>

            <div className="flex max-w-xl gap-2">
              <input
                ref={purchaseRef}
                id="ripple-purchase"
                name="purchase"
                type="text"
                value={purchaseDraft}
                disabled={disabled}
                onChange={(e) => {
                  setPurchaseDraft(e.target.value);
                  setPurchaseNotice(null);
                  clearFieldError("purchases");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddPurchase();
                  }
                }}
                placeholder="e.g. Edible oil and fat"
                aria-invalid={Boolean(errors.purchases)}
                aria-describedby={purchaseDescribedBy}
                className="field min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={handleAddPurchase}
                disabled={disabled}
                className="btn btn-line shrink-0"
              >
                Add
              </button>
            </div>

            {errors.purchases ? (
              <FieldError id="ripple-purchase-error">{errors.purchases}</FieldError>
            ) : null}

            {!errors.purchases && purchaseNotice ? (
              <p id="ripple-purchase-notice" role="status" className="text-[16px] text-quiet">
                {purchaseNotice}
              </p>
            ) : null}

            {purchases.length > 0 ? (
              <ul aria-label="Added purchases" className="mt-1 flex flex-wrap gap-2">
                {purchases.map((item, index) => (
                  <li
                    key={`${index}-${item}`}
                    className="inline-flex max-w-full items-center rounded-full bg-sky pl-4 font-semibold text-accent"
                  >
                    <span className="min-w-0 break-words py-1.5">{item}</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePurchase(index)}
                      disabled={disabled}
                      aria-label={`Remove ${item}`}
                      className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-accent hover:text-card disabled:opacity-60"
                    >
                      <CrossIcon className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {beforeSubmit ? <div>{beforeSubmit}</div> : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <button type="submit" disabled={disabled} className="btn btn-go px-7 text-[18px]">
              Show the route
              <ArrowIcon />
            </button>
            {onOpenSaved ? (
              <button
                type="button"
                onClick={onOpenSaved}
                disabled={disabled}
                className="btn btn-line"
              >
                Open the saved example
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-2.5 border-t border-line pt-5">
            <p className="text-[16px] leading-6 text-quiet">
              Or fill in an example, then change what you like:
            </p>
            <div className="flex flex-wrap gap-2">
              <ExampleButton disabled={disabled} onClick={() => handleUseExample(BAKERY_EXAMPLE_REQUEST)}>
                Use the bakery example
              </ExampleButton>
              {EXAMPLE_EVENTS.map(({ name, request }) => (
                <ExampleButton key={name} disabled={disabled} onClick={() => handleUseExample(request)}>
                  {name}
                </ExampleButton>
              ))}
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}

/** Metro lines that run into the form. They are drawn once and mean nothing on their own. */
function HeroLines() {
  const lines = [
    { d: "M760 -10V60L640 180V420", className: "stroke-signal", delay: 0 },
    { d: "M800 -10V76L664 212V420", className: "stroke-card/35", delay: 180 },
    { d: "M840 -10V92L688 244V420", className: "stroke-card/20", delay: 360 },
  ];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 900 400"
      fill="none"
      preserveAspectRatio="xMaxYMin slice"
      className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[70%] lg:block"
    >
      {lines.map(({ d, className, delay }) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          strokeWidth={11}
          strokeLinejoin="round"
          className={`route-reveal ${className}`}
          style={{ "--delay": `${delay}ms` } as React.CSSProperties}
        />
      ))}
      <circle cx={700} cy={120} r={11} strokeWidth={5} className="fill-accent stroke-card" />
      <circle cx={732} cy={144} r={11} strokeWidth={5} className="fill-accent stroke-card" />
    </svg>
  );
}

function ExampleButton(props: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      {...props}
      className="min-h-[44px] cursor-pointer rounded-full border-2 border-line px-4 pb-1.5 pt-2 text-[16px] font-semibold leading-5 text-accent transition-colors hover:border-accent hover:bg-sky disabled:opacity-60"
    />
  );
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="text-[16px] font-semibold leading-6 text-caution">
      {children}
    </p>
  );
}

function TextField({
  id,
  name,
  label,
  placeholder,
  inputRef,
  value,
  error,
  disabled,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  error?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="field"
      />
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
}
