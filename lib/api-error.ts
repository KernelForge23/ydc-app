import type { ApiError } from "./ripple/types";

const STATUS: Record<ApiError["error"], number> = {
  invalid_request: 400,
  access_code: 401,
  not_configured: 503,
  failed: 502,
};

/** The one shape of every refusal from our own routes. */
export function refuse(error: ApiError["error"], message: string): Response {
  return Response.json({ error, message } satisfies ApiError, {
    status: STATUS[error],
    headers: { "Cache-Control": "no-store" },
  });
}

const MAX_BODY_BYTES = 10 * 1_024;

/** Reads a small JSON body. Gives undefined if it is too large, broken or not JSON. */
export async function readSmallJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES || !request.body) return undefined;
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return undefined;
      }
      parts.push(part.value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
  } catch {
    return undefined;
  }
}
