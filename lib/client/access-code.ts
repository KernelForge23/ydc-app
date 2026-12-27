const STORAGE_KEY = "ripple-access-code";

/** Shown at every box that asks for the code. It says where the code is, never what it is. */
export const WHERE_TO_FIND_CODE =
  "Judges: you can find the access code at the end of our project description.";

/**
 * Reads the access code from sessionStorage only (never localStorage, URL, or logs).
 * Returns an empty string during SSR or when storage is unavailable.
 */
export function getAccessCode(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.sessionStorage.getItem(STORAGE_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

/** Saves the access code until the browser tab closes. Clears if blank. */
export function setAccessCode(code: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = code.trim();
    if (trimmed.length === 0) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

export function clearAccessCode(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
