import { bakerySample } from "@/data/bakery-sample";
import type {
  RippleRequest,
  RippleRun,
  RippleStreamEvent,
} from "@/lib/ripple/types";

export interface PracticeStreamOptions {
  request?: RippleRequest;
  sample?: RippleRun;
  /** Delay between emitted events in ms (defaults to ~15s total). */
  delayMs?: number;
  signal?: AbortSignal;
  /** Split chunks in awkward byte positions to exercise stream buffering. */
  awkwardChunks?: boolean;
  /** Override run timestamp (useful for deterministic tests). */
  startedAt?: string;
}

/**
 * Practice mode is strictly development-only and always ignored in production.
 */
export function isPracticeModeEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_RIPPLE_PRACTICE === "1"
  );
}

/**
 * Builds the exact sequence of stream events from a sample run:
 * start -> summary sources -> summary -> nodes -> checking links ->
 * remaining sources -> labelled links (one disputed link first arrives as
 * supported, then flips to disputed) -> actions -> companies -> notices -> done.
 */
export function buildPracticeEvents(
  sample: RippleRun = bakerySample,
  request?: RippleRequest,
  startedAt: string = new Date().toISOString(),
): RippleStreamEvent[] {
  const events: RippleStreamEvent[] = [];
  const sentSourceIds = new Set<string>();

  events.push({
    type: "start",
    id: `${sample.id}-practice`,
    startedAt,
    request: request ?? sample.request,
  });

  // 1. Summary sources, then summary
  const summarySourceSet = new Set(sample.summarySourceIds);
  for (const source of sample.sources) {
    if (summarySourceSet.has(source.id)) {
      events.push({ type: "source", source });
      sentSourceIds.add(source.id);
    }
  }

  events.push({
    type: "summary",
    text: sample.summary,
    sourceIds: [...sample.summarySourceIds],
  });

  // 2. All nodes, then all links as `checking`
  for (const node of sample.nodes) {
    events.push({ type: "node", node });
  }
  for (const link of sample.links) {
    events.push({
      type: "link",
      link: {
        ...link,
        status: "checking",
        score: null,
        scoreParts: null,
        evidence: [],
      },
    });
  }

  // 3. Remaining sources before the links that cite them
  for (const source of sample.sources) {
    if (!sentSourceIds.has(source.id)) {
      events.push({ type: "source", source });
      sentSourceIds.add(source.id);
    }
  }

  // 4. Labelled links; let the first disputed link arrive as supported first
  const disputedFlipLink = sample.links.find((l) => l.status === "disputed");
  if (disputedFlipLink) {
    events.push({
      type: "link",
      link: {
        ...disputedFlipLink,
        status: "supported",
        evidence: disputedFlipLink.evidence.filter(
          (item) => item.stance === "supports",
        ),
      },
    });
  }

  for (const link of sample.links) {
    if (link.id !== disputedFlipLink?.id) {
      events.push({ type: "link", link });
    }
  }

  // 5. Flip the disputed link after opposing evidence arrives
  if (disputedFlipLink) {
    events.push({ type: "link", link: disputedFlipLink });
  }

  // 6. Actions, optional companies, notices, done
  for (const action of sample.actions) {
    events.push({ type: "action", action });
  }
  for (const company of sample.companies) {
    events.push({ type: "company", company });
  }
  for (const notice of sample.notices) {
    events.push({ type: "notice", notice });
  }

  events.push({ type: "done" });
  return events;
}

function splitBytesAwkwardly(
  lines: string[],
  encoder: TextEncoder,
): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  let carryover = new Uint8Array(0);

  for (let i = 0; i < lines.length; i += 1) {
    const lineBytes = encoder.encode(`${lines[i]}\n`);
    const combined = new Uint8Array(carryover.length + lineBytes.length);
    combined.set(carryover, 0);
    combined.set(lineBytes, carryover.length);

    if (i === lines.length - 1) {
      chunks.push(combined);
      carryover = new Uint8Array(0);
    } else {
      // Alternate awkward cut ratios so chunks break mid-JSON and mid-UTF-8
      const cutRatio = i % 3 === 0 ? 0.37 : i % 3 === 1 ? 0.71 : 0.52;
      const cutAt = Math.max(1, Math.min(combined.length - 1, Math.floor(combined.length * cutRatio)));
      chunks.push(combined.slice(0, cutAt));
      carryover = combined.slice(cutAt);
    }
  }

  if (carryover.length > 0) {
    chunks.push(carryover);
  }
  return chunks;
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Returns a real streamed HTTP Response carrying practice events over ~15 seconds.
 */
export function createPracticeResponse(
  options: PracticeStreamOptions = {},
): Response {
  const {
    request,
    sample = bakerySample,
    delayMs,
    signal,
    awkwardChunks = true,
    startedAt,
  } = options;

  const events = buildPracticeEvents(sample, request, startedAt);
  const lines = events.map((event) => JSON.stringify(event));
  const encoder = new TextEncoder();
  const chunks = awkwardChunks
    ? splitBytesAwkwardly(lines, encoder)
    : lines.map((line) => encoder.encode(`${line}\n`));

  const stepDelayMs =
    delayMs ?? Math.max(200, Math.floor(15_000 / Math.max(1, chunks.length)));

  const closeSafely = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    try {
      controller.close();
    } catch {
      // Stream may already be closed or cancelled by consumer
    }
  };

  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const chunk of chunks) {
        if (signal?.aborted || cancelled) {
          closeSafely(controller);
          return;
        }
        try {
          controller.enqueue(chunk);
        } catch {
          return;
        }
        await waitWithSignal(stepDelayMs, signal);
      }
      if (!cancelled) {
        closeSafely(controller);
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
