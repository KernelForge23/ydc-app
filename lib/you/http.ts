import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { failsOnPurpose } from "../fail-switch";

const ADDRESS = {
  search: "https://ydc-index.io/v1/search",
  extract: "https://ydc-index.io/v1/extract",
  research: "https://api.you.com/v1/research",
  finance_research: "https://api.you.com/v1/finance_research",
  answer: "https://api.you.com/v1/answer",
} as const;

export type YouApi = keyof typeof ADDRESS;

const RETRY_STATUSES = new Set([429, 500, 503, 504]);
const DEFAULT_WAIT_MS = 1_000;
const LONGEST_WAIT_MS = 5_000;

/**
 * Every failure from You.com. The message is safe to log: it never contains
 * the key, the headers or the reply.
 *
 * `code` is "timeout", "cancelled", "network", "bad_reply", "not_configured",
 * "invalid_request", "http_error", or a code sent by You.com.
 */
export class YouError extends Error {
  constructor(
    readonly api: YouApi,
    readonly code: string,
    readonly status: number | null = null,
  ) {
    super(`You.com ${api} failed: ${code}${status ? ` (status ${status})` : ""}`);
    this.name = "YouError";
  }
}

/** With no credit left, every further call fails too, so there is no point in making it. */
export const isOutOfCredit = (error: unknown): boolean =>
  error instanceof YouError && error.status === 402;

export interface CallOptions {
  /** Cancels the call, for example when the user leaves. */
  signal?: AbortSignal;
}

interface InternalOptions extends CallOptions {
  /** Covers the whole call, including the retry. */
  timeoutMs: number;
  retryWaitMs?: number;
  cacheDir?: string;
}

/** Sends one request and returns the reply after checking it against `schema`. */
export async function callYou<T>(
  api: YouApi,
  body: object,
  schema: z.ZodType<T>,
  options: InternalOptions,
): Promise<T> {
  if (options.signal?.aborted) throw new YouError(api, "cancelled");

  if (api !== "answer" && failsOnPurpose(api === "finance_research" ? "finance" : api)) {
    throw new YouError(api, "failed_on_purpose");
  }

  const cacheFile = cachePath(api, body, options.cacheDir);
  if (cacheFile) {
    const saved = await readSaved(cacheFile, schema);
    if (saved) return saved.data;
  }

  const key = process.env.YDC_API_KEY?.trim();
  // A key with odd characters would be repeated in fetch's own error message.
  if (!key || !/^[\x21-\x7e]+$/.test(key)) throw new YouError(api, "not_configured");

  const timeout = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const stopReason = () =>
    options.signal?.aborted
      ? new YouError(api, "cancelled")
      : timeout.aborted
        ? new YouError(api, "timeout")
        : null;

  for (let attempt = 1; ; attempt++) {
    let failure: YouError;
    let waitMs = options.retryWaitMs ?? DEFAULT_WAIT_MS;
    let mayRetry: boolean;

    try {
      const response = await fetch(ADDRESS[api], {
        method: "POST",
        headers: { "X-API-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
      const reply = parseJson(await response.text());

      if (response.ok) {
        const checked = schema.safeParse(reply);
        if (!checked.success) throw new YouError(api, "bad_reply", response.status);
        if (cacheFile) await save(cacheFile, reply);
        return checked.data;
      }

      const problem = readProblem(reply);
      failure = new YouError(api, problem.code ?? "http_error", response.status);
      mayRetry = RETRY_STATUSES.has(response.status) && problem.retryable !== false;
      waitMs = readRetryAfter(response.headers.get("retry-after")) ?? waitMs;
    } catch (error) {
      const stopped = stopReason();
      if (stopped) throw stopped;
      if (error instanceof YouError) throw error;
      // The original error is dropped on purpose, because it can repeat headers.
      failure = new YouError(api, "network");
      mayRetry = true;
    }

    if (!mayRetry || attempt === 2) throw failure;
    await wait(waitMs, signal);
    const stopped = stopReason();
    if (stopped) throw stopped;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Reads only a short code from an error reply, never its free text. */
function readProblem(reply: unknown): { code?: string; retryable?: boolean } {
  const error = (reply as { error?: { code?: unknown; retryable?: unknown } } | null | undefined)
    ?.error;
  return {
    code:
      typeof error?.code === "string" && /^[a-z_]{1,40}$/.test(error.code) ? error.code : undefined,
    retryable: typeof error?.retryable === "boolean" ? error.retryable : undefined,
  };
}

/** Milliseconds to wait, or null when the header is missing, odd or too long. */
function readRetryAfter(header: string | null): number | null {
  if (!header?.trim()) return null;
  const seconds = Number(header);
  const ms = Number.isNaN(seconds) ? Date.parse(header) - Date.now() : seconds * 1_000;
  return ms >= 0 && ms <= LONGEST_WAIT_MS ? ms : null;
}

/** Waits, but ends early if the call is cancelled or runs out of time. */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
  });
}

/** Saved replies are for development only, and only when switched on. */
function cachePath(api: YouApi, body: object, dir?: string): string | null {
  if (process.env.RIPPLE_CACHE !== "on" || process.env.NODE_ENV === "production") return null;
  const hash = createHash("sha256").update(JSON.stringify([api, body])).digest("hex");
  return path.join(dir ?? path.join(process.cwd(), ".ripple-cache"), `${api}-${hash}.json`);
}

async function readSaved<T>(file: string, schema: z.ZodType<T>): Promise<{ data: T } | null> {
  try {
    const checked = schema.safeParse(JSON.parse(await readFile(file, "utf8")));
    return checked.success ? { data: checked.data } : null;
  } catch {
    return null;
  }
}

/** Writes to a temporary name first, so a half-written file is never read. */
async function save(file: string, reply: unknown): Promise<void> {
  try {
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(reply), "utf8");
    await rename(temporary, file);
  } catch {
    // Saving is a convenience. The reply itself is still good.
  }
}
