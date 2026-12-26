"use client";

import { useId, useMemo, useRef, useState } from "react";
import {
  MAX_CHANGE_PERCENT,
  MAX_WHAT_IF_ROWS,
  MIN_CHANGE_PERCENT,
  calculateWhatIf,
  formatPercentOneDecimal,
  formatRupees,
  parseRupeeAmount,
} from "@/lib/client/what-if";

export interface WhatIfProps {
  /** Purchase names copied from the form. Every price box starts empty. */
  initialPurchases: readonly string[];
}

interface WhatIfRowDraft {
  id: string;
  label: string;
  amountText: string;
}

const MAX_LABEL_LENGTH = 60;

function createInitialRows(
  initialPurchases: readonly string[],
): WhatIfRowDraft[] {
  const cleaned = initialPurchases
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .slice(0, MAX_WHAT_IF_ROWS);

  if (cleaned.length === 0) {
    return [{ id: "row-1", label: "", amountText: "" }];
  }

  return cleaned.map((label, idx) => ({
    id: `row-${idx + 1}`,
    label: label.slice(0, MAX_LABEL_LENGTH),
    amountText: "",
  }));
}

function formatSliderBadge(percent: number): string {
  if (percent > 0) return `+${percent}%`;
  if (percent < 0) return `−${Math.abs(percent)}%`;
  return "0%";
}

export function WhatIf({ initialPurchases }: WhatIfProps) {
  const reactId = useId();
  const headingId = `${reactId}-whatif-heading`;
  const itemNameId = `${reactId}-whatif-item`;
  const sliderId = `${reactId}-whatif-slider`;
  const radioGroupName = `${reactId}-whatif-choice`;

  const nextIdRef = useRef(
    Math.max(1, Math.min(MAX_WHAT_IF_ROWS, initialPurchases.length)) + 1,
  );
  const [itemName, setItemName] = useState("");
  const [rows, setRows] = useState<WhatIfRowDraft[]>(() =>
    createInitialRows(initialPurchases),
  );
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [percentChange, setPercentChange] = useState(0);

  const parsedRows = useMemo(() => {
    return rows.map((row) => ({
      ...row,
      parsed: parseRupeeAmount(row.amountText),
    }));
  }, [rows]);

  const hasValidationError = parsedRows.some((row) => !row.parsed.ok);

  const result = useMemo(() => {
    const values = parsedRows.map((row) => ({
      id: row.id,
      label: row.label.trim() || "this cost",
      paise: row.parsed.ok ? row.parsed.paise : null,
    }));
    return calculateWhatIf(values, selectedRowId, percentChange);
  }, [parsedRows, selectedRowId, percentChange]);

  const chosenRow =
    selectedRowId !== null
      ? parsedRows.find((row) => row.id === selectedRowId) ?? null
      : null;
  const chosenLabel = chosenRow?.label.trim() || "this cost";
  const chosenHasValidAmount = Boolean(
    chosenRow && chosenRow.parsed.ok && chosenRow.parsed.paise !== null,
  );

  const itemDisplay = itemName.trim() || "one item";

  function handleUpdateLabel(id: string, value: string) {
    setRows((prev) =>
      prev.map((row) =>
        row.id === id
          ? { ...row, label: value.slice(0, MAX_LABEL_LENGTH) }
          : row,
      ),
    );
  }

  function handleUpdateAmount(id: string, value: string) {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, amountText: value } : row)),
    );
  }

  function handleAddRow() {
    setRows((prev) => {
      if (prev.length >= MAX_WHAT_IF_ROWS) return prev;
      const newId = `row-${nextIdRef.current}`;
      nextIdRef.current += 1;
      return [...prev, { id: newId, label: "", amountText: "" }];
    });
  }

  function handleRemoveRow(id: string) {
    setRows((prev) => prev.filter((row) => row.id !== id));
    // Never silently pick another row when the chosen row is removed.
    setSelectedRowId((current) => (current === id ? null : current));
  }

  const equationText =
    result.includedRows.length > 0
      ? `${result.includedRows.map((row) => formatRupees(row.paise)).join(" + ")} = ${formatRupees(result.oldTotalPaise)}`
      : null;

  const percentShareText = formatPercentOneDecimal(
    result.diffPaise,
    result.oldTotalPaise,
  );

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-lg border border-line bg-card p-6"
    >
      <div className="flex flex-col gap-1">
        <h2
          id={headingId}
          className="text-[18px] font-semibold leading-7 text-ink"
        >
          What-if calculator
        </h2>
        <p className="text-[14px] leading-5 text-quiet">
          Type your own cost for {itemDisplay} to test what a percentage change
          would add up to in rupees. Nothing is sent or saved.
        </p>
      </div>

      <div className="flex flex-col gap-1 sm:max-w-xs">
        <label
          htmlFor={itemNameId}
          className="text-[14px] font-medium leading-5 text-ink"
        >
          Item name (optional)
        </label>
        <input
          id={itemNameId}
          type="text"
          value={itemName}
          onChange={(e) => setItemName(e.target.value.slice(0, 40))}
          placeholder="one item"
          className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet"
        />
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-[14px] font-semibold leading-5 text-ink">
          Costs for {itemDisplay} (pick one to change)
        </legend>

        <div className="flex flex-col gap-2">
          {parsedRows.map((row, idx) => {
            const errorMsg = row.parsed.ok ? null : row.parsed.error;
            const errorId = `${reactId}-${row.id}-error`;
            const labelInputId = `${reactId}-${row.id}-label`;
            const amountInputId = `${reactId}-${row.id}-amount`;
            const radioId = `${reactId}-${row.id}-radio`;
            const isSelected = selectedRowId === row.id;

            return (
              <div
                key={row.id}
                className={[
                  "flex flex-col gap-2 rounded-lg border p-4",
                  isSelected
                    ? "border-accent bg-page"
                    : "border-line bg-page",
                ].join(" ")}
              >
                <div className="grid grid-cols-1 gap-2 min-[900px]:grid-cols-[auto_minmax(0,1fr)_168px_auto] min-[900px]:items-center">
                  <label
                    htmlFor={radioId}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] font-medium leading-5 text-ink min-[900px]:pr-2"
                  >
                    <input
                      id={radioId}
                      type="radio"
                      name={radioGroupName}
                      checked={isSelected}
                      onChange={() => setSelectedRowId(row.id)}
                      className="h-4 w-4 accent-accent"
                    />
                    <span className="min-[900px]:sr-only">
                      Change {row.label.trim() || `cost ${idx + 1}`}
                    </span>
                  </label>

                  <div className="min-w-0">
                    <label htmlFor={labelInputId} className="sr-only">
                      Cost name {idx + 1}
                    </label>
                    <input
                      id={labelInputId}
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        handleUpdateLabel(row.id, e.target.value)
                      }
                      placeholder={`Cost ${idx + 1} (for example, oil and fat)`}
                      className="min-h-[44px] w-full rounded-lg border border-field bg-card px-4 py-2 text-[16px] leading-6 text-ink placeholder:text-quiet"
                    />
                  </div>

                  <div className="min-w-0">
                    <label htmlFor={amountInputId} className="sr-only">
                      Amount in rupees for{" "}
                      {row.label.trim() || `cost ${idx + 1}`}
                    </label>
                    <div className="relative flex items-center">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-4 text-[16px] text-quiet"
                      >
                        ₹
                      </span>
                      <input
                        id={amountInputId}
                        type="text"
                        inputMode="decimal"
                        value={row.amountText}
                        onChange={(e) =>
                          handleUpdateAmount(row.id, e.target.value)
                        }
                        placeholder="0"
                        aria-invalid={Boolean(errorMsg)}
                        aria-describedby={errorMsg ? errorId : undefined}
                        className="min-h-[44px] w-full rounded-lg border border-field bg-card py-2 pl-8 pr-4 text-[16px] leading-6 text-ink placeholder:text-quiet"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveRow(row.id)}
                    aria-label={`Remove ${row.label.trim() || `cost ${idx + 1}`}`}
                    className="min-h-[44px] cursor-pointer justify-self-start rounded-lg border border-line bg-card px-4 py-2 text-[14px] font-medium text-quiet hover:text-ink min-[900px]:justify-self-end"
                  >
                    Remove
                  </button>
                </div>

                {errorMsg ? (
                  <p
                    id={errorId}
                    role="alert"
                    className="text-[14px] font-medium leading-5 text-caution"
                  >
                    {errorMsg}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <button
            type="button"
            disabled={rows.length >= MAX_WHAT_IF_ROWS}
            onClick={handleAddRow}
            className="min-h-[44px] cursor-pointer rounded-lg border border-field bg-card px-4 py-2 text-[14px] font-medium text-ink hover:bg-page disabled:cursor-not-allowed disabled:opacity-60"
          >
            Add row
          </button>
          {rows.length >= MAX_WHAT_IF_ROWS ? (
            <p className="text-[14px] leading-5 text-quiet">
              Maximum of {MAX_WHAT_IF_ROWS} rows reached.
            </p>
          ) : null}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2 rounded-lg border border-line bg-page p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={sliderId}
            className="text-[14px] font-semibold leading-5 text-ink"
          >
            {selectedRowId
              ? `Try a change for ${chosenLabel}: ${formatSliderBadge(percentChange)}`
              : `Try a change: ${formatSliderBadge(percentChange)}`}
          </label>
          {percentChange !== 0 ? (
            <button
              type="button"
              onClick={() => setPercentChange(0)}
              className="min-h-[44px] cursor-pointer rounded-lg border border-line bg-card px-4 py-1 text-[14px] font-medium text-accent hover:bg-page min-[900px]:min-h-[32px]"
            >
              Reset to 0%
            </button>
          ) : null}
        </div>

        <input
          id={sliderId}
          type="range"
          min={MIN_CHANGE_PERCENT}
          max={MAX_CHANGE_PERCENT}
          step={1}
          value={percentChange}
          onChange={(e) => setPercentChange(Number(e.target.value))}
          className="h-11 w-full cursor-pointer accent-accent"
        />

        <div className="relative h-5 text-[14px] leading-5 text-quiet">
          <span className="absolute left-0">−50%</span>
          <span className="absolute left-[33.333%] -translate-x-1/2">0%</span>
          <span className="absolute right-0">+100%</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-line bg-page p-4">
        {hasValidationError ? (
          <p className="text-[14px] font-medium leading-5 text-caution">
            Fix the highlighted amount to include it in the total.
          </p>
        ) : null}

        {equationText ? (
          <>
            <p className="break-words text-[16px] font-semibold leading-6 text-ink">
              {equationText}
            </p>

            {selectedRowId === null ? (
              <p className="text-[14px] leading-5 text-quiet">
                Choose a cost above and move the slider to try a change.
              </p>
            ) : !chosenHasValidAmount ? (
              <p className="text-[14px] leading-5 text-quiet">
                Enter an amount for {chosenLabel} to try a change.
              </p>
            ) : result.appliedPercent === 0 ? (
              <p className="text-[14px] leading-5 text-quiet">
                No change to {chosenLabel} yet. Move the slider to test a rise
                or drop.
              </p>
            ) : result.diffPaise === 0 ? (
              <p className="break-words text-[16px] leading-6 text-ink">
                With {chosenLabel}{" "}
                {result.appliedPercent > 0
                  ? `up ${result.appliedPercent}%`
                  : `down ${Math.abs(result.appliedPercent)}%`}
                : {formatRupees(result.newTotalPaise)} (no change).
              </p>
            ) : (
              <p className="break-words text-[16px] leading-6 text-ink">
                With {chosenLabel}{" "}
                {result.appliedPercent > 0
                  ? `up ${result.appliedPercent}%`
                  : `down ${Math.abs(result.appliedPercent)}%`}
                : {formatRupees(result.newTotalPaise)}, which is{" "}
                {formatRupees(Math.abs(result.diffPaise))}{" "}
                {result.diffPaise > 0 ? "more" : "less"}
                {percentShareText ? ` (${percentShareText})` : ""}.
              </p>
            )}
          </>
        ) : (
          <p className="text-[14px] leading-5 text-quiet">
            Type your own cost for {itemDisplay} to see the total.
          </p>
        )}
      </div>

      <p className="border-t border-line pt-4 text-[14px] leading-5 text-quiet">
        Your own numbers. This is not a forecast.
      </p>
    </section>
  );
}
