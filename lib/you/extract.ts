import { z } from "zod";
import { callYou, type CallOptions } from "./http";
import { looseText } from "./reply";

export interface ExtractedPage {
  /** The address that was asked for. */
  url: string;
  title: string;
  /**
   * The page as Markdown, or "" when there was none. A missing page can still
   * arrive as a success holding "404 Page not found", so check before trusting it.
   */
  text: string;
}

const reply = z.object({
  title: looseText,
  contents: z
    .object({ full_page: z.object({ markdown: looseText }).nullish().catch(null) })
    .nullish()
    .catch(null),
});

export async function extract(url: string, options: CallOptions = {}): Promise<ExtractedPage> {
  const page = await callYou(
    "extract",
    // You.com's own limit, in seconds, ends just before ours.
    { url, timeout: 14, full_page: { extraction_formats: ["markdown"] } },
    reply,
    { ...options, timeoutMs: 15_000 },
  );
  return { url, title: page.title, text: page.contents?.full_page?.markdown ?? "" };
}
