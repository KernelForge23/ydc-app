import type { ExtractedPage } from "../you/extract";
import { cleanText, MIN_QUOTE } from "./quote-check";

const SHORTEST_PAGE = 800;
const AROUND = 500;
const GAP = " [...] ";

export interface PageText {
  /** What the model may read. */
  excerpt: string;
  /** What a quote is checked against. A quote must be inside one of these. */
  passages: string[];
}

/**
 * Decides which text to trust for a page, or null when there is none. When the page opens,
 * only the page counts: Search can still hold words that have since been removed from it,
 * and a reader would look for them in vain. Search's passages count only when it can't be
 * opened, which includes a missing page that arrives as a success.
 */
export function choosePageText(
  page: ExtractedPage | null,
  highlights: string[],
  maxLength: number,
): PageText | null {
  const pieces = highlights.flatMap(sentences);
  const text = cleanText(page?.text ?? "");
  const found = pieces.filter((piece) => piece.length >= MIN_QUOTE && text.includes(piece));

  const isRealPage =
    text.length >= SHORTEST_PAGE &&
    (found.length > 0 || !looksLikeError(page?.title ?? "", text));
  if (isRealPage) return { excerpt: around(text, found, maxLength), passages: [text] };

  if (pieces.length === 0) return null;
  // Search joins separate parts of a page into one highlight, so each sentence stands alone.
  return { excerpt: around(pieces.join(GAP), [], maxLength), passages: pieces };
}

/**
 * The full page, or null when it is missing, very short or an error page. The hints only
 * help to choose the excerpt. They are never trusted as the words of the page.
 */
export function chooseFullPage(
  page: ExtractedPage | null,
  hints: string[],
  maxLength: number,
): PageText | null {
  const text = cleanText(page?.text ?? "");
  if (text.length < SHORTEST_PAGE || looksLikeError(page?.title ?? "", text)) return null;
  const found = hints
    .flatMap(sentences)
    .filter((piece) => piece.length >= MIN_QUOTE && text.includes(piece));
  return { excerpt: around(text, found, maxLength), passages: [text] };
}

/** Splits at the end of a sentence, even where Search left out the space after it. */
const sentences = (highlight: string): string[] =>
  highlight
    .split(/\n+/)
    .flatMap((line) => cleanText(line).split(/(?<=[.!?]["')]?)(?:\s+|(?=\p{Lu}))/u))
    .map((piece) => piece.trim())
    .filter(Boolean);

function looksLikeError(title: string, text: string): boolean {
  return /\b404\b|page (?:was )?not found|access (?:is |was )?denied|enable javascript/i.test(
    `${title} ${text.slice(0, 500)}`,
  );
}

/** The parts of a text around some passages, or its start when there are none. */
function around(text: string, found: string[], maxLength: number): string {
  if (text.length <= maxLength) return text;
  if (found.length === 0) return cutToWords(text, 0, maxLength);

  const kept: [number, number][] = [];
  let left = maxLength;
  for (const piece of found) {
    const at = text.indexOf(piece);
    if (kept.some(([start, end]) => at >= start && at + piece.length <= end)) continue;
    const start = Math.max(0, at - AROUND);
    const end = Math.min(text.length, at + piece.length + AROUND);
    if (end - start + GAP.length > left) continue;
    left -= end - start + GAP.length;
    kept.push([start, end]);
  }
  if (kept.length === 0) return cutToWords(text, text.indexOf(found[0]), maxLength);

  const merged: [number, number][] = [];
  for (const [start, end] of kept.sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => cutToWords(text, start, end - start)).join(GAP);
}

function cutToWords(text: string, start: number, length: number): string {
  let part = text.slice(start, start + length);
  if (start > 0) part = part.replace(/^\S*\s/, "");
  if (start + length < text.length) part = part.replace(/\s\S*$/, "");
  return part;
}
