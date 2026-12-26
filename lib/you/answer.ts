import { z } from "zod";
import { callYou, YouError, type CallOptions } from "./http";
import { goodItems, looseText, textList, webUrl } from "./reply";

export const MAX_ANSWER_QUERY = 400;

export interface AnswerInput {
  query: string;
  freshness?: string;
  country?: string;
}

export interface AnswerResult {
  text: string;
  /** Pages the answer cites. Often empty, and then the answer is unsourced. */
  citations: { url: string; excerpts: string[] }[];
  /** Pages that were searched. These are not proof of anything in the answer. */
  results: { url: string; title: string }[];
}

const reply = z.object({
  answer: z.string(),
  // Here the address is called "source", not "url".
  citations: goodItems(
    z
      .object({ source: webUrl, excerpts: textList })
      .transform(({ source, excerpts }) => ({ url: source, excerpts })),
  ),
  results: z
    .object({ web: goodItems(z.object({ url: webUrl, title: looseText })) })
    .nullish()
    .catch(null),
});

export async function answer(
  { query, freshness, country }: AnswerInput,
  options: CallOptions = {},
): Promise<AnswerResult> {
  if (!query.trim() || query.length > MAX_ANSWER_QUERY) {
    throw new YouError("answer", "invalid_request");
  }
  const { answer: text, citations, results } = await callYou(
    "answer",
    { query, freshness, country },
    reply,
    { ...options, timeoutMs: 20_000 },
  );
  return { text, citations, results: results?.web ?? [] };
}
