import { checkAccess } from "@/lib/access";
import { readSmallJson, refuse } from "@/lib/api-error";
import { askAboutLink, asksForShareAdvice } from "@/lib/ripple/ask";
import { askAnswerSchema, askRequestSchema, MAX_INPUT_LENGTH } from "@/lib/ripple/schema";
import { isOutOfCredit, YouError } from "@/lib/you/http";

/** Seconds. A little more than the Answer API's own limit. */
export const maxDuration = 30;

/** Answers one question about one link of the map. */
export async function POST(request: Request): Promise<Response> {
  const access = checkAccess(request);
  if (!process.env.YDC_API_KEY || access === "closed") {
    return refuse("not_configured", "Questions are not set up here yet.");
  }
  if (access === "refused") return refuse("access_code", "Questions need the right access code.");

  const input = askRequestSchema.safeParse(await readSmallJson(request));
  if (!input.success) {
    return refuse("invalid_request", `Please ask a question of at most ${MAX_INPUT_LENGTH} characters.`);
  }
  if (asksForShareAdvice(input.data.question)) {
    return refuse(
      "invalid_request",
      "Ripple can't help with shares or investing. Try asking about prices, supply or costs.",
    );
  }

  try {
    const reply = askAnswerSchema.parse(await askAboutLink(input.data, { signal: request.signal }));
    return Response.json(reply, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Our own errors are safe to log. Of any other, only the name is.
    const reason = error instanceof YouError ? error.message : error instanceof Error ? error.name : "unknown";
    if (!request.signal.aborted) console.error(`Ripple question failed: ${reason}`);
    return refuse(
      "failed",
      isOutOfCredit(error)
        ? "Our search credit has run out, so questions are paused."
        : "We couldn't get an answer. Please try again in a minute.",
    );
  }
}
