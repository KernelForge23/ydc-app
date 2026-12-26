import { z } from "zod";
import { callYou, type CallOptions } from "./http";
import { goodItems, looseText, textList, webUrl } from "./reply";

export interface ResearchSource {
  url: string;
  title: string;
  snippets: string[];
}

export interface ResearchResult<T> {
  content: T;
  /** Match every address inside `content` against these. The model can misspell one. */
  sources: ResearchSource[];
}

export interface ResearchInput<T> {
  input: string;
  /** The shape of the answer. Use plain objects, arrays, texts, booleans and nullable values. */
  schema: z.ZodType<T>;
}

const source = z.object({ url: webUrl, title: looseText, snippets: textList });

/** Opposing evidence. It took 12 to 40 seconds in our tests, and costs $0.05 a call. */
export function research<T>(
  input: ResearchInput<T>,
  options: CallOptions = {},
): Promise<ResearchResult<T>> {
  return ask("research", "standard", 60_000, input, options);
}

/** Company facts. About a minute and $0.11 a call. */
export function financeResearch<T>(
  input: ResearchInput<T>,
  options: CallOptions = {},
): Promise<ResearchResult<T>> {
  return ask("finance_research", "deep", 90_000, input, options);
}

async function ask<T>(
  api: "research" | "finance_research",
  effort: "standard" | "deep",
  timeoutMs: number,
  { input, schema }: ResearchInput<T>,
  options: CallOptions,
): Promise<ResearchResult<T>> {
  const reply = z.object({ output: z.object({ content: schema, sources: goodItems(source) }) });
  const { output } = await callYou(
    api,
    { input, research_effort: effort, output_schema: toOutputSchema(schema) },
    reply,
    { ...options, timeoutMs },
  );
  return output;
}

const SUPPORTED = new Set([
  "type", "properties", "required", "additionalProperties", "items", "enum", "const",
  "anyOf", "description", "$defs", "$ref",
]);

/**
 * You.com accepts only part of JSON Schema and refuses the call otherwise. This
 * catches a wrong shape while we write the code, before a call is paid for.
 */
export function toOutputSchema(schema: z.ZodType): object {
  const json = { ...z.toJSONSchema(schema) } as Record<string, unknown>;
  delete json.$schema;
  if (json.type !== "object") throw new TypeError("The output schema must be an object");
  check(json);
  return json;
}

function check(part: unknown): void {
  if (typeof part !== "object" || part === null) return;
  const node = part as Record<string, unknown>;
  for (const key of Object.keys(node)) {
    if (!SUPPORTED.has(key)) throw new TypeError(`You.com does not support "${key}" in a schema`);
  }
  const properties = (node.properties ?? {}) as Record<string, unknown>;
  if (node.type === "object") {
    const required = new Set((node.required ?? []) as string[]);
    if (node.additionalProperties !== false || Object.keys(properties).some((p) => !required.has(p))) {
      throw new TypeError("Every property must be required. Use nullable() for empty values");
    }
  }
  Object.values(properties).forEach(check);
  Object.values((node.$defs ?? {}) as object).forEach(check);
  check(node.items);
  if (Array.isArray(node.anyOf)) node.anyOf.forEach(check);
}
