import { sealJson, unsealJson } from "./crypto";
import type { AuthUser, Session, SessionPayload } from "./types";
import { isAuthUser } from "./validation";

export const SESSION_COOKIE = "legacylens_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const CLOCK_SKEW_MS = 60_000;

function isSessionPayload(value: unknown): value is SessionPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<SessionPayload>;
  return (
    payload.v === 1 &&
    typeof payload.iat === "number" &&
    Number.isFinite(payload.iat) &&
    typeof payload.exp === "number" &&
    Number.isFinite(payload.exp) &&
    isAuthUser(payload.user)
  );
}

export function createSessionToken(
  user: AuthUser,
  secret: string,
  now = Date.now(),
): string {
  const payload: SessionPayload = {
    v: 1,
    user,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  return sealJson(payload, secret);
}

export function readSessionToken(
  token: string,
  secret: string,
  now = Date.now(),
): Session | null {
  const payload = unsealJson<SessionPayload>(token, secret);
  if (!isSessionPayload(payload)) return null;
  if (payload.exp <= now) return null;
  if (payload.iat > now + CLOCK_SKEW_MS) return null;

  return { user: payload.user, expiresAt: payload.exp };
}

export function sessionCookieOptions(origin: string) {
  return {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function expiredSessionCookieOptions(origin: string) {
  return { ...sessionCookieOptions(origin), maxAge: 0 };
}
