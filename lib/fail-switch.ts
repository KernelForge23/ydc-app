type Service = "search" | "extract" | "research" | "gemini" | "finance" | "answer";

/**
 * For development only: RIPPLE_FAIL=search (or another service) makes that service fail
 * on purpose, to show what the user gets. Several can be given, with commas.
 */
export function failsOnPurpose(service: Service): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return (process.env.RIPPLE_FAIL ?? "").split(",").some((name) => name.trim().toLowerCase() === service);
}
