import type { AuthUser } from "./types";

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmailAddress(value: string): boolean {
  return value.length <= 320 && EMAIL_PATTERN.test(value);
}

export function sanitizeDisplayName(value: unknown, email: string): string {
  const candidate =
    typeof value === "string"
      ? value
          .replace(/[\u0000-\u001f\u007f]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      : "";
  const fallback = email.split("@")[0]?.slice(0, 80) || "Google user";
  return (candidate || fallback).slice(0, 100);
}

export function sanitizePictureUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const hostname = url.hostname.toLowerCase();
    if (
      hostname !== "googleusercontent.com" &&
      !hostname.endsWith(".googleusercontent.com")
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function isAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== "object") return false;
  const user = value as Partial<AuthUser>;
  return (
    typeof user.sub === "string" &&
    user.sub.length > 0 &&
    user.sub.length <= 255 &&
    typeof user.email === "string" &&
    isEmailAddress(user.email) &&
    typeof user.name === "string" &&
    user.name.length > 0 &&
    user.name.length <= 100 &&
    (user.picture === null ||
      (typeof user.picture === "string" &&
        sanitizePictureUrl(user.picture) === user.picture))
  );
}
