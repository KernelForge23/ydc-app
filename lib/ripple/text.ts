/** Tidies spaces and cuts long text at the end of a word. */
export function shorten(text: string, max: number): string {
  const tidy = text.replace(/\s+/g, " ").trim();
  if (tidy.length <= max) return tidy;
  return `${tidy.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
