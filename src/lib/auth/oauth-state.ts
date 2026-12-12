import {
  constantTimeEqual,
  randomToken,
  sealJson,
  sha256Base64Url,
  unsealJson,
} from "./crypto";
import type { OAuthStatePayload } from "./types";
import { safeNextPath } from "./url";

export const OAUTH_COOKIE_PREFIX = "legacylens_oauth_";
export const OAUTH_COOKIE_PATH = "/api/auth/google";
export const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const OAUTH_STATE_TTL_MS = OAUTH_STATE_TTL_SECONDS * 1000;
const CLOCK_SKEW_MS = 60_000;
const STATE_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

export interface CreatedOAuthState {
  state: string;
  cookieName: string;
  cookieValue: string;
  codeChallenge: string;
  redirectUri: string;
  next: string;
}

export function oauthCookieName(state: string): string | null {
  if (!STATE_PATTERN.test(state)) return null;
  return `${OAUTH_COOKIE_PREFIX}${state}`;
}

export function createOAuthState(input: {
  next: string;
  redirectUri: string;
  secret: string;
  now?: number;
}): CreatedOAuthState {
  const nonce = randomToken(24);
  const verifier = randomToken(48);
  const next = safeNextPath(input.next);
  const payload: OAuthStatePayload = {
    v: 1,
    nonce,
    verifier,
    next,
    redirectUri: input.redirectUri,
    iat: input.now ?? Date.now(),
  };

  return {
    state: nonce,
    cookieName: `${OAUTH_COOKIE_PREFIX}${nonce}`,
    cookieValue: sealJson(payload, input.secret),
    codeChallenge: sha256Base64Url(verifier),
    redirectUri: input.redirectUri,
    next,
  };
}

export function readOAuthState(
  cookieValue: string,
  secret: string,
  now = Date.now(),
): OAuthStatePayload | null {
  const payload = unsealJson<OAuthStatePayload>(cookieValue, secret);
  if (!payload || typeof payload !== "object") return null;

  if (
    payload.v !== 1 ||
    typeof payload.nonce !== "string" ||
    !STATE_PATTERN.test(payload.nonce) ||
    typeof payload.verifier !== "string" ||
    payload.verifier.length < 43 ||
    payload.verifier.length > 128 ||
    typeof payload.redirectUri !== "string" ||
    payload.redirectUri.length === 0 ||
    payload.redirectUri.length > 2048 ||
    typeof payload.next !== "string" ||
    typeof payload.iat !== "number" ||
    !Number.isFinite(payload.iat)
  ) {
    return null;
  }

  if (safeNextPath(payload.next) !== payload.next) return null;
  if (payload.iat > now + CLOCK_SKEW_MS) return null;
  if (now - payload.iat > OAUTH_STATE_TTL_MS) return null;

  try {
    const redirect = new URL(payload.redirectUri);
    if (redirect.protocol !== "http:" && redirect.protocol !== "https:") {
      return null;
    }
  } catch {
    return null;
  }

  return payload;
}

export function verifyOAuthState(
  state: string,
  payload: OAuthStatePayload | null,
): payload is OAuthStatePayload {
  return Boolean(payload) && constantTimeEqual(state, payload!.nonce);
}
