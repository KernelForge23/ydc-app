import { createHash, timingSafeEqual } from "node:crypto";

export const ACCESS_HEADER = "x-ripple-code";

/** "closed" means the site has no code set, so nobody may start a paid run. */
export type Access = "allowed" | "refused" | "closed";

/** Live runs cost money, so on the public site they always need the access code. */
export function checkAccess(request: Request): Access {
  const code = process.env.RIPPLE_ACCESS_CODE?.trim();
  if (!code) return process.env.NODE_ENV === "production" ? "closed" : "allowed";
  const given = request.headers.get(ACCESS_HEADER)?.trim() ?? "";
  // Hashes have equal lengths, and the comparison takes the same time for any wrong code.
  return timingSafeEqual(hash(given), hash(code)) ? "allowed" : "refused";
}

const hash = (text: string) => createHash("sha256").update(text).digest();
