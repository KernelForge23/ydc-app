import { checkAccess } from "@/lib/access";
import { readSmallJson, refuse } from "@/lib/api-error";
import { runEngine } from "@/lib/ripple/run-engine";
import { MAX_INPUT_LENGTH, MAX_PURCHASES, rippleRequestSchema } from "@/lib/ripple/schema";

/** Seconds. A little more than the engine's own limit, so that it can end properly. */
export const maxDuration = 120;

/** Runs the engine and sends one JSON event a line, each as soon as it is ready. */
export async function POST(request: Request): Promise<Response> {
  const access = checkAccess(request);
  if (!process.env.YDC_API_KEY || !process.env.GEMINI_API_KEY || access === "closed") {
    return refuse("not_configured", "Live runs are not set up here yet. Please open the saved example.");
  }
  if (access === "refused") {
    return refuse("access_code", "Live runs need the right access code.");
  }
  const input = rippleRequestSchema.safeParse(await readSmallJson(request));
  if (!input.success) {
    return refuse(
      "invalid_request",
      `Please fill in the event, business and city, with at most ${MAX_INPUT_LENGTH} characters each, and at most ${MAX_PURCHASES} purchases.`,
    );
  }

  const user = new AbortController();
  const leave = () => user.abort();
  if (request.signal.aborted) leave();
  request.signal.addEventListener("abort", leave, { once: true });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Not awaited, so the response starts now and fills up while the engine runs.
      void runEngine(input.data, {
        signal: user.signal,
        emit: (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)),
      })
        .catch(() => console.error("Ripple could not write to the stream"))
        .finally(() => {
          request.signal.removeEventListener("abort", leave);
          if (!user.signal.aborted) controller.close();
        });
    },
    cancel: leave,
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
