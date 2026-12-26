export const MIN_QUOTE = 30;
export const MAX_QUOTE = 300;

/**
 * Removes only what a reader can't see or wouldn't call a difference, such as
 * Markdown marks, curly quote marks and line breaks. Words, numbers and capitals stay.
 */
export function cleanText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "")
    .replace(/[*_`#|\\]/g, "")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C-\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True only if the quote is on the page word for word. There is no "nearly":
 * one different letter or digit is a no, and so is a quote cut inside a word or number.
 */
export function quoteIsOnPage(quote: string, page: string): boolean {
  const wanted = cleanText(quote);
  if (wanted.length < MIN_QUOTE || wanted.length > MAX_QUOTE) return false;
  const text = cleanText(page);
  for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + 1)) {
    if (isWhole(text, at, at + wanted.length)) return true;
  }
  return false;
}

function isWhole(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 2), start);
  const after = text.slice(end, end + 2);
  const first = text.slice(start, start + 1);
  const last = text.slice(end - 1, end);
  const letter = /[\p{L}\p{M}\p{N}]/u;
  if (letter.test(first) && letter.test(before.slice(-1))) return false;
  if (letter.test(last) && letter.test(after.slice(0, 1))) return false;
  // "5 per cent" out of "1.5 per cent", "10-5 per cent" or "-5 per cent".
  if (/\d/.test(first) && /(?:\d[.,]|-)$/.test(before)) return false;
  // "rose 5" out of "rose 5.5", "rose 5,000" or "rose 5%".
  if (/\d/.test(last) && /^(?:[.,]\d|%)/.test(after)) return false;
  return true;
}
