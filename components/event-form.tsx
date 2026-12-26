"use client";

import { useRef, useState } from "react";
import { BAKERY_EXAMPLE_REQUEST } from "@/lib/client/bakery-example";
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
  /** Optional handler for the saved example button (hidden until Phase B8). */
  onOpenSaved?: () => void;
  /** Optional initial values (e.g. when returning to the form after a failure). */
  initialValue?: Partial<RippleRequest>;
  /** Optional extra content rendered directly above the main submit button (e.g. access code in B7). */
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

  function handleUseBakeryExample() {
    if (disabled) return;
    submittedRef.current = false;
    setEvent(BAKERY_EXAMPLE_REQUEST.event);
    setBusinessType(BAKERY_EXAMPLE_REQUEST.businessType);
    setCity(BAKERY_EXAMPLE_REQUEST.city);
    setPurchases([...BAKERY_EXAMPLE_REQUEST.purchases]);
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
    <section
      aria-labelledby="ripple-start-heading"
      className="mx-auto w-full max-w-2xl rounded-lg border border-line bg-card p-6 sm:p-8"
    >
      <div className="mb-6">
        <h1
          id="ripple-start-heading"
          className="text-[28px] font-semibold leading-tight tracking-tight text-ink"
        >
          See how the news may affect your business
        </h1>
        <p className="mt-2 text-[16px] leading-6 text-quiet">
          Every link comes with a source you can check.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label
            htmlFor="ripple-event"
            className="text-[14px] font-semibold leading-5 text-ink"
          >
            News event
          </label>
          <input
            ref={eventRef}
            id="ripple-event"
            name="event"
            type="text"
            value={event}
            disabled={disabled}
            onChange={(e) => {
              setEvent(e.target.value);
              clearFieldError("event");
            }}
            placeholder="e.g. Shipping disruption in the Strait of Hormuz"
            aria-invalid={Boolean(errors.event)}
            aria-describedby={errors.event ? "ripple-event-error" : undefined}
            className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet disabled:opacity-60"
          />
          {errors.event ? (
            <p
              id="ripple-event-error"
              role="alert"
              className="text-[14px] font-medium leading-5 text-caution"
            >
              {errors.event}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-4">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="ripple-business-type"
              className="text-[14px] font-semibold leading-5 text-ink"
            >
              Type of business
            </label>
            <input
              ref={businessTypeRef}
              id="ripple-business-type"
              name="businessType"
              type="text"
              value={businessType}
              disabled={disabled}
              onChange={(e) => {
                setBusinessType(e.target.value);
                clearFieldError("businessType");
              }}
              placeholder="e.g. Bakery"
              aria-invalid={Boolean(errors.businessType)}
              aria-describedby={
                errors.businessType ? "ripple-business-type-error" : undefined
              }
              className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet disabled:opacity-60"
            />
            {errors.businessType ? (
              <p
                id="ripple-business-type-error"
                role="alert"
                className="text-[14px] font-medium leading-5 text-caution"
              >
                {errors.businessType}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="ripple-city"
              className="text-[14px] font-semibold leading-5 text-ink"
            >
              City
            </label>
            <input
              ref={cityRef}
              id="ripple-city"
              name="city"
              type="text"
              value={city}
              disabled={disabled}
              onChange={(e) => {
                setCity(e.target.value);
                clearFieldError("city");
              }}
              placeholder="e.g. Pune"
              aria-invalid={Boolean(errors.city)}
              aria-describedby={errors.city ? "ripple-city-error" : undefined}
              className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet disabled:opacity-60"
            />
            {errors.city ? (
              <p
                id="ripple-city-error"
                role="alert"
                className="text-[14px] font-medium leading-5 text-caution"
              >
                {errors.city}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label
            htmlFor="ripple-purchase"
            className="text-[14px] font-semibold leading-5 text-ink"
          >
            Main purchases (optional)
          </label>
          <p
            id="ripple-purchase-hint"
            className="text-[14px] leading-5 text-quiet"
          >
            Add up to {MAX_PURCHASES} things you buy regularly. Press Enter or
            select Add after each one. ({purchases.length} of {MAX_PURCHASES}{" "}
            added)
          </p>

          <div className="flex flex-col gap-2 sm:flex-row">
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
              className="min-h-[44px] flex-1 rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet disabled:opacity-60"
            />
            <button
              type="button"
              onClick={handleAddPurchase}
              disabled={disabled}
              className="min-h-[44px] shrink-0 rounded-lg border border-field bg-card px-4 py-2 text-[16px] font-medium text-ink hover:bg-page disabled:opacity-60"
            >
              Add
            </button>
          </div>

          {errors.purchases ? (
            <p
              id="ripple-purchase-error"
              role="alert"
              className="text-[14px] font-medium leading-5 text-caution"
            >
              {errors.purchases}
            </p>
          ) : null}

          {!errors.purchases && purchaseNotice ? (
            <p
              id="ripple-purchase-notice"
              role="status"
              className="text-[14px] leading-5 text-quiet"
            >
              {purchaseNotice}
            </p>
          ) : null}

          {purchases.length > 0 ? (
            <ul
              aria-label="Added purchases"
              className="mt-2 flex flex-wrap gap-2"
            >
              {purchases.map((item, index) => (
                <li
                  key={`${index}-${item}`}
                  className="inline-flex max-w-full items-center gap-2 rounded-lg border border-line bg-page px-4 py-2 text-[14px] leading-5 text-ink"
                >
                  <span className="break-words">{item}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePurchase(index)}
                    disabled={disabled}
                    aria-label={`Remove ${item}`}
                    className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg text-[16px] font-semibold text-quiet hover:text-ink disabled:opacity-60 min-[900px]:min-h-[32px] min-[900px]:min-w-[32px] min-[900px]:text-[14px]"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {beforeSubmit ? <div>{beforeSubmit}</div> : null}

        <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="submit"
            disabled={disabled}
            className="min-h-[44px] rounded-lg bg-accent px-6 py-2 text-[16px] font-semibold text-card hover:opacity-95 disabled:opacity-60"
          >
            Show the ripple
          </button>

          <button
            type="button"
            onClick={handleUseBakeryExample}
            disabled={disabled}
            className="min-h-[44px] rounded-lg border border-line bg-card px-4 py-2 text-[16px] font-medium text-ink hover:bg-page disabled:opacity-60"
          >
            Use the bakery example
          </button>

          {onOpenSaved ? (
            <button
              type="button"
              onClick={onOpenSaved}
              disabled={disabled}
              className="min-h-[44px] rounded-lg px-4 py-2 text-[16px] font-medium text-accent underline-offset-4 hover:underline disabled:opacity-60"
            >
              Open the saved example
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
