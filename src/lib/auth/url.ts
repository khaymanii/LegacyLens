const MAX_NEXT_LENGTH = 2048;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const INTERNAL_PATH = /^\/(?:login|api)(?:\/|$|\?|#)/;

/**
 * Keep post-login redirects on this origin and out of auth/API endpoints.
 * This blocks open redirects such as `//evil.example`, `/\evil.example`, and
 * absolute URLs while preserving a local path, query, and hash.
 */
export function safeNextPath(
  value: string | null | undefined,
  fallback = "/",
): string {
  if (typeof value !== "string") return fallback;

  const candidate = value.trim();
  if (
    !candidate ||
    candidate.length > MAX_NEXT_LENGTH ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    CONTROL_CHARACTERS.test(candidate)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(candidate, "http://legacylens.invalid");
    if (parsed.origin !== "http://legacylens.invalid") return fallback;

    const next = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (INTERNAL_PATH.test(next)) return fallback;
    return next;
  } catch {
    return fallback;
  }
}
