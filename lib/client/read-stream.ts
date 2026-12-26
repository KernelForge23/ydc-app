import { streamEventSchema } from "@/lib/ripple/schema";
import type { RippleStreamEvent } from "@/lib/ripple/types";

export interface StreamReadResult {
  outcome: "done" | "error" | "incomplete" | "aborted";
  errorMessage?: string;
  skippedLines: number;
}

/**
 * Reads a newline-delimited JSON stream from a Response.
 * - Uses streaming UTF-8 decoding so split characters/emoji survive.
 * - Buffers unfinished lines and handles a final line with no trailing newline.
 * - Validates every line against streamEventSchema, skipping and counting bad ones.
 * - Stops on the first `done` or `error`. Ending without either returns `incomplete`.
 */
export async function readRippleStream(
  response: Response,
  onEvent: (event: RippleStreamEvent) => void,
  signal?: AbortSignal,
  onSkippedLine?: (rawLine: string) => void,
): Promise<StreamReadResult> {
  if (signal?.aborted) {
    return { outcome: "aborted", skippedLines: 0 };
  }

  if (!response.body) {
    return {
      outcome: "incomplete",
      errorMessage: "The stream stopped before finishing.",
      skippedLines: 0,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let skippedLines = 0;

  function processLine(rawLine: string): StreamReadResult | null {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line.trim().length === 0) {
      return null;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      skippedLines += 1;
      onSkippedLine?.(line);
      return null;
    }

    const validated = streamEventSchema.safeParse(parsed);
    if (!validated.success) {
      skippedLines += 1;
      onSkippedLine?.(line);
      return null;
    }

    const event = validated.data;
    onEvent(event);

    if (event.type === "done") {
      return { outcome: "done", skippedLines };
    }
    if (event.type === "error") {
      return { outcome: "error", errorMessage: event.message, skippedLines };
    }
    return null;
  }

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        return { outcome: "aborted", skippedLines };
      }

      const { done, value } = await reader.read();

      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        return { outcome: "aborted", skippedLines };
      }

      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);

        const terminal = processLine(line);
        if (terminal) {
          await reader.cancel().catch(() => {});
          return terminal;
        }

        newlineIndex = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();
    if (buffer.length > 0) {
      const lines = buffer.split("\n");
      for (const line of lines) {
        const terminal = processLine(line);
        if (terminal) {
          return terminal;
        }
      }
    }

    return {
      outcome: "incomplete",
      errorMessage: "The stream stopped before finishing.",
      skippedLines,
    };
  } finally {
    reader.releaseLock();
  }
}
