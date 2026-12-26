import { z } from "zod";
import { callYou, type CallOptions } from "./http";
import { goodItems, looseText, textList, webUrl } from "./reply";

export interface SearchInput {
  query: string;
  count?: number;
  /** "day", "week", "month", "year" or "2026-01-01to2026-04-01". */
  freshness?: string;
  /** Two-letter country code, such as "IN". */
  country?: string;
}

export interface SearchResult {
  url: string;
  title: string;
  description: string;
  /** The date You.com reports for the page, unchanged. Null when it gives none. */
  pageAge: string | null;
  /** Passages from the page that match the query. */
  highlights: string[];
}

const result = z
  .object({
    url: webUrl,
    title: looseText,
    description: looseText,
    page_age: z.string().nullable().catch(null).default(null),
    contents: z.object({ highlights: textList }).nullish().catch(null),
  })
  .transform(
    (page): SearchResult => ({
      url: page.url,
      title: page.title,
      description: page.description,
      pageAge: page.page_age,
      highlights: page.contents?.highlights ?? [],
    }),
  );

const reply = z.object({ results: z.object({ web: goodItems(result) }).nullish() });

export async function search(
  { query, count = 6, freshness, country }: SearchInput,
  options: CallOptions = {},
): Promise<SearchResult[]> {
  const { results } = await callYou(
    "search",
    { query, count, freshness, country, extraction: { extraction_mode: "highlights" } },
    reply,
    { ...options, timeoutMs: 10_000 },
  );
  return results?.web ?? [];
}
