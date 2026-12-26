import rawBakeryRun from "@/data/bakery-run.json";
import { formatIsoDate } from "@/components/evidence-panel";
import { rippleRunSchema } from "@/lib/ripple/schema";
import type { RippleRun } from "@/lib/ripple/types";

/**
 * Validates a saved run JSON payload against rippleRunSchema.
 * Refuses any run that isn't marked "saved" or still has a link in "checking".
 */
export function parseSavedRun(raw: unknown): RippleRun | null {
  const parsed = rippleRunSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (parsed.data.mode !== "saved") return null;
  if (parsed.data.links.some((link) => link.status === "checking")) {
    return null;
  }
  return parsed.data;
}

/** Loads and validates the real saved bakery run checked into data/bakery-run.json. */
export function getSavedBakeryRun(): RippleRun | null {
  return parseSavedRun(rawBakeryRun);
}

/** Formats the run's own startedAt date without timezone shifting. */
export function formatSavedRunDate(startedAt: string): string {
  const datePart = startedAt.slice(0, 10);
  return formatIsoDate(datePart);
}

/**
 * Serializes a finished live run for data/bakery-run.json.
 * Changes only `mode` to "saved" — never alters quotes, dates, scores, or labels.
 */
export function buildSavedRunJson(run: RippleRun): string {
  const saved: RippleRun = { ...run, mode: "saved" };
  return `${JSON.stringify(saved, null, 2)}\n`;
}

/** Triggers a browser download of the finished live run as bakery-run.json. */
export function triggerRunDownload(
  run: RippleRun,
  filename = "bakery-run.json",
): void {
  const json = buildSavedRunJson(run);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
