import { z } from "zod";
import type {
  AskAnswer,
  AskRequest,
  RippleRequest,
  RippleRun,
  RippleStreamEvent,
} from "./types";

export const MAX_INPUT_LENGTH = 200;
export const MAX_PURCHASES = 5;

const text = z.string().trim().min(1).max(MAX_INPUT_LENGTH);
const id = z.string().min(1);
/** A real calendar date, YYYY-MM-DD. */
const isoDate = z.iso.date();
/** Only ordinary web links may reach the screen. */
const webUrl = z.url({ protocol: /^https?$/ });

export const rippleRequestSchema = z.object({
  event: text,
  businessType: text,
  city: text,
  purchases: z.array(text).max(MAX_PURCHASES),
}) satisfies z.ZodType<RippleRequest>;

export const askRequestSchema = z.object({
  question: text,
  claim: text,
  event: text,
  city: text,
}) satisfies z.ZodType<AskRequest>;

export const askAnswerSchema = z.object({
  text: z.string(),
  sources: z.array(
    z.object({ url: webUrl, title: z.string(), excerpt: z.string().nullable() }),
  ),
}) satisfies z.ZodType<AskAnswer>;

const node = z.object({
  id,
  kind: z.enum(["event", "effect", "impact"]),
  label: z.string().min(1),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  direction: z.enum(["up", "down", "unclear"]),
});

const source = z.object({
  id,
  url: webUrl,
  title: z.string(),
  publisher: z.string(),
  publishedAt: isoDate.nullable(),
  tier: z.enum(["official", "news", "trade", "other"]),
  originId: id,
});

const link = z.object({
  id,
  from: id,
  to: id,
  claim: z.string().min(1),
  status: z.enum(["checking", "supported", "limited", "disputed", "unproven"]),
  score: z.number().min(0).max(100).nullable(),
  scoreParts: z
    .object({
      source: z.number(),
      recency: z.number(),
      independence: z.number(),
      directness: z.number(),
    })
    .nullable(),
  evidence: z.array(
    z.object({
      sourceId: id,
      quote: z.string().min(1),
      stance: z.enum(["supports", "contradicts"]),
      directness: z.enum(["states", "implies"]),
    }),
  ),
});

const action = z.object({ id, text: z.string().min(1), linkIds: z.array(id).min(1) });
const company = z.object({
  id,
  name: z.string().min(1),
  exposure: z.string().min(1),
  sourceIds: z.array(id).min(1),
});
const notice = z.object({ id, message: z.string().min(1) });

export const streamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start"),
    id,
    startedAt: z.iso.datetime(),
    request: rippleRequestSchema,
  }),
  z.object({ type: z.literal("summary"), text: z.string(), sourceIds: z.array(id) }),
  z.object({ type: z.literal("node"), node }),
  z.object({ type: z.literal("source"), source }),
  z.object({ type: z.literal("link"), link }),
  z.object({ type: z.literal("action"), action }),
  z.object({ type: z.literal("company"), company }),
  z.object({ type: z.literal("notice"), notice }),
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("error"), message: z.string() }),
]) satisfies z.ZodType<RippleStreamEvent>;

export const rippleRunSchema = z.object({
  id,
  mode: z.enum(["live", "saved"]),
  startedAt: z.iso.datetime(),
  request: rippleRequestSchema,
  summary: z.string(),
  summarySourceIds: z.array(id),
  nodes: z.array(node),
  links: z.array(link),
  sources: z.array(source),
  actions: z.array(action),
  companies: z.array(company),
  notices: z.array(notice),
}) satisfies z.ZodType<RippleRun>;
