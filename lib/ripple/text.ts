/** Tidies spaces and cuts long text at the end of a word. */
export function shorten(text: string, max: number): string {
  const tidy = text.replace(/\s+/g, " ").trim();
  if (tidy.length <= max) return tidy;
  return `${tidy.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** Says that something will happen. Ripple never does. */
export const PROMISE =
  /\b(?:will|won't|shall)\s+(?:\w+\s+){0,2}(?:rise|increase|climb|jump|surge|soar|fall|drop|decrease|save|cost|be (?:higher|lower|cheaper))\b|\bguarantee|\bcertain(?:ly)? to\b/i;
/** A web or email address, which has no place in a sentence we show. */
export const ADDRESS = /https?:|www\.|\S@\S/i;

/** Shares and investing, on which Ripple gives no advice. */
export const INVESTING = /\bshares\b|\bshare prices?\b|\binvest|\bstock (?:market|exchange)|\bmutual fund|\bfutures\b|\bsecurities\b|\bcrypto/i;
