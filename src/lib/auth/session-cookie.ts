import { createHash, randomBytes } from "node:crypto";

export const SESSION_COOKIE = "legacylens_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isValidSessionToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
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
