export const MAX_WHAT_IF_ROWS = 10;
export const MIN_CHANGE_PERCENT = -50;
export const MAX_CHANGE_PERCENT = 100;
export const MAX_AMOUNT_RUPEES = 100_000;
export const MAX_AMOUNT_PAISE = MAX_AMOUNT_RUPEES * 100;

export interface WhatIfRowValue {
  id: string;
  label: string;
  paise: number | null;
}

export type ParseAmountResult =
  | { ok: true; paise: number | null }
  | { ok: false; error: string };

export interface WhatIfResult {
  includedRows: Array<{ id: string; label: string; paise: number }>;
  oldTotalPaise: number;
  newTotalPaise: number;
  diffPaise: number;
  /** Change relative to the old total in percent (e.g. 4.09), or null when old total is 0. */
  totalPercentChange: number | null;
  /** The chosen row's adjusted amount in paise, or null if no valid row is chosen. */
  adjustedRowPaise: number | null;
  appliedPercent: number;
}

// Accepts plain digits, Western grouping (1,200 / 100,000), or Indian grouping (1,00,000).
const VALID_NUMBER_PATTERN =
  /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/;

/**
 * Parses a rupee string into exact integer paise (no floating-point math).
 * Empty strings return `paise: null` so blank rows are ignored calmly.
 */
export function parseRupeeAmount(raw: string): ParseAmountResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, paise: null };
  }

  if (trimmed.startsWith("-")) {
    return { ok: false, error: "Enter 0 or a positive amount." };
  }

  if (!VALID_NUMBER_PATTERN.test(trimmed)) {
    return {
      ok: false,
      error: "Enter numbers only (for example, 18 or 1,200).",
    };
  }

  const normalized = trimmed.replaceAll(",", "");
  const [wholePart, fracPart = ""] = normalized.split(".");

  if (fracPart.length > 2) {
    return { ok: false, error: "Use at most 2 decimal places." };
  }

  // Guard against overflowing JS safe integers before parsing.
  const strippedWhole = wholePart.replace(/^0+/, "") || "0";
  if (strippedWhole.length > 6) {
    return { ok: false, error: "Enter ₹1,00,000 or less." };
  }

  const whole = Number(strippedWhole);
  const paiseFraction = Number(fracPart.padEnd(2, "0"));
  const totalPaise = whole * 100 + paiseFraction;

  if (totalPaise > MAX_AMOUNT_PAISE) {
    return { ok: false, error: "Enter ₹1,00,000 or less." };
  }

  return { ok: true, paise: totalPaise };
}

/** Clamps slider percent to the supported integer range [-50, 100]. */
export function clampChangePercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  const rounded = Math.round(percent);
  return Math.min(MAX_CHANGE_PERCENT, Math.max(MIN_CHANGE_PERCENT, rounded));
}

/**
 * Calculates totals in integer paise.
 * Rounds the chosen cost once, at the end: `floor((paise * (100 + pct) + 50) / 100)`.
 */
export function calculateWhatIf(
  rows: readonly WhatIfRowValue[],
  selectedRowId: string | null,
  percentChange: number,
): WhatIfResult {
  const appliedPercent = clampChangePercent(percentChange);
  const includedRows: Array<{ id: string; label: string; paise: number }> = [];
  let oldTotalPaise = 0;
  let newTotalPaise = 0;
  let adjustedRowPaise: number | null = null;

  for (const row of rows) {
    if (row.paise === null) continue;
    includedRows.push({ id: row.id, label: row.label, paise: row.paise });
    oldTotalPaise += row.paise;

    if (selectedRowId !== null && row.id === selectedRowId) {
      // Exact integer half-up rounding once at the end of the chosen cost.
      const scaled = row.paise * (100 + appliedPercent);
      const adjusted = Math.floor((scaled + 50) / 100);
      adjustedRowPaise = adjusted;
      newTotalPaise += adjusted;
    } else {
      newTotalPaise += row.paise;
    }
  }

  const diffPaise = newTotalPaise - oldTotalPaise;
  const totalPercentChange =
    oldTotalPaise === 0 ? null : (diffPaise * 100) / oldTotalPaise;

  return {
    includedRows,
    oldTotalPaise,
    newTotalPaise,
    diffPaise,
    totalPercentChange,
    adjustedRowPaise,
    appliedPercent,
  };
}

const INDIAN_INT_FORMATTER = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/**
 * Formats integer paise in Indian rupee style using integer parts only.
 * Whole rupees omit `.00` (e.g. `₹88`, `₹1,200`); fractional amounts show 2 decimals (`₹91.60`, `₹0.30`).
 */
export function formatRupees(paise: number): string {
  const rounded = Math.round(paise);
  const sign = rounded < 0 ? "−" : "";
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedWhole = INDIAN_INT_FORMATTER.format(whole);
  if (rem === 0) {
    return `${sign}₹${formattedWhole}`;
  }
  return `${sign}₹${formattedWhole}.${String(rem).padStart(2, "0")}`;
}

/** Formats the share of total change rounded to 1 decimal place (omitting trailing `.0`). */
export function formatPercentOneDecimal(
  diffPaise: number,
  oldTotalPaise: number,
): string | null {
  if (oldTotalPaise <= 0) return null;
  const tenths = Math.round((Math.abs(diffPaise) * 1000) / oldTotalPaise);
  if (tenths % 10 === 0) {
    return `${tenths / 10}%`;
  }
  return `${(tenths / 10).toFixed(1)}%`;
}
