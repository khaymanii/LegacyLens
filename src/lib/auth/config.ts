import { getDatabaseUrl } from "@/lib/db/config";

import type { AuthConfig, AuthConfigResult } from "./types";
import { isEmailAddress } from "./validation";

const MIN_SECRET_LENGTH = 32;
export const AUTH_REDIRECT_PATH = "/api/auth/google/callback";

export function parseEmailAllowlist(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => isEmailAddress(entry)),
  );
}

export function parseDomainAllowlist(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase().replace(/^@/, ""))
      .filter((entry) =>
        /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(entry),
      ),
  );
}

export function getSessionSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = env.AUTH_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export function getConfiguredOrigin(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = env.AUTH_URL?.trim();
  if (!raw) return null;

  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.pathname !== "/" || url.search || url.hash) return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function getAuthConfig(
  env: Record<string, string | undefined> = process.env,
): AuthConfigResult {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const sessionSecret = getSessionSecret(env);
  const rawAuthUrl = env.AUTH_URL?.trim() ?? "";
  const configuredOrigin = getConfiguredOrigin(env);
  const rawAllowedEmails = env.AUTH_ALLOWED_EMAILS?.trim() ?? "";
  const rawAllowedDomains = env.AUTH_ALLOWED_DOMAINS?.trim() ?? "";
  const allowedEmails = parseEmailAllowlist(rawAllowedEmails);
  const allowedDomains = parseDomainAllowlist(rawAllowedDomains);

  const missing: string[] = [];
  if (!clientId) missing.push("GOOGLE_CLIENT_ID");
  if (!clientSecret) missing.push("GOOGLE_CLIENT_SECRET");
  if (!sessionSecret) missing.push("AUTH_SECRET");
  if (!getDatabaseUrl(env)) missing.push("DATABASE_URL");
  if (rawAuthUrl && !configuredOrigin) missing.push("AUTH_URL");

  // Fail closed when an allowlist is present but contains a typo. Silently
  // dropping invalid entries could otherwise turn a restrictive allowlist into
  // an open one.
  if (rawAllowedEmails) {
    const entries = new Set(
      rawAllowedEmails
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean),
    );
    if (entries.size !== allowedEmails.size) {
      missing.push("AUTH_ALLOWED_EMAILS");
    }
  }
  if (rawAllowedDomains) {
    const entries = new Set(
      rawAllowedDomains
        .split(",")
        .map((entry) => entry.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean),
    );
    if (entries.size !== allowedDomains.size) {
      missing.push("AUTH_ALLOWED_DOMAINS");
    }
  }

  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      message: `Google sign-in is not configured. Missing or invalid: ${missing.join(", ")}.`,
    };
  }

  return {
    ok: true,
    config: {
      clientId,
      clientSecret,
      sessionSecret: sessionSecret as string,
      configuredOrigin,
      allowedEmails,
      allowedDomains,
    },
  };
}

export function getRequestOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): string {
  return getConfiguredOrigin(env) ?? new URL(request.url).origin;
}

function firstHeaderValue(value: string | null): string | null {
  return value?.split(",")[0]?.trim() || null;
}

/**
 * Used by server-rendered pages that do not expose a Request object. The
 * configured AUTH_URL always wins; forwarded headers are only a display
 * fallback for local development and preview deployments.
 */
export function getOriginFromHeaders(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = getConfiguredOrigin(env);
  if (configured) return configured;

  const host =
    firstHeaderValue(headers.get("x-forwarded-host")) ??
    headers.get("host") ??
    "localhost:3000";
  const protocol =
    firstHeaderValue(headers.get("x-forwarded-proto")) === "https"
      ? "https"
      : "http";

  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function getRedirectUri(origin: string): string {
  return `${origin}${AUTH_REDIRECT_PATH}`;
}

export function isSecureOrigin(origin: string): boolean {
  return origin.startsWith("https://");
}
