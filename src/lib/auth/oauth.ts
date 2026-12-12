import { AuthError } from "./errors";
import type { AuthConfig, AuthUser } from "./types";
import {
  isEmailAddress,
  sanitizeDisplayName,
  sanitizePictureUrl,
} from "./validation";

const GOOGLE_AUTHORIZATION_ENDPOINT =
  "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT =
  "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_TIMEOUT_MS = 15_000;

export function buildGoogleAuthorizationUrl(
  config: AuthConfig,
  input: { redirectUri: string; state: string; codeChallenge: string },
): string {
  const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
    access_type: "online",
    prompt: "select_account",
    include_granted_scopes: "true",
  }).toString();
  return url.toString();
}

export async function exchangeGoogleCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  config: AuthConfig;
}): Promise<{ accessToken: string }> {
  const body = new URLSearchParams({
    code: input.code,
    client_id: input.config.clientId,
    client_secret: input.config.clientSecret,
    redirect_uri: input.redirectUri,
    grant_type: "authorization_code",
    code_verifier: input.codeVerifier,
  });

  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });
  } catch {
    throw new AuthError("token_exchange");
  }

  if (!response.ok) throw new AuthError("token_exchange");

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new AuthError("token_exchange");
  }

  if (!data || typeof data !== "object") {
    throw new AuthError("token_exchange");
  }
  const accessToken = (data as { access_token?: unknown }).access_token;
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new AuthError("token_exchange");
  }

  return { accessToken };
}

export async function fetchGoogleProfile(
  accessToken: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });
  } catch {
    throw new AuthError("profile_fetch");
  }

  if (!response.ok) throw new AuthError("profile_fetch");

  try {
    return await response.json();
  } catch {
    throw new AuthError("profile_fetch");
  }
}

export function createUserFromGoogleProfile(
  profile: unknown,
  config: AuthConfig,
): AuthUser {
  if (!profile || typeof profile !== "object") {
    throw new AuthError("profile_invalid");
  }

  const record = profile as Record<string, unknown>;
  const sub = typeof record.sub === "string" ? record.sub.trim() : "";
  if (!sub || sub.length > 255) {
    throw new AuthError("profile_invalid");
  }

  const email =
    typeof record.email === "string"
      ? record.email.trim().toLowerCase()
      : "";
  if (!isEmailAddress(email)) {
    throw new AuthError("profile_invalid");
  }

  const verified =
    record.email_verified === true || record.email_verified === "true";
  if (!verified) {
    throw new AuthError("email_unverified");
  }

  const domain = email.split("@")[1] ?? "";
  const hasAllowlist =
    config.allowedEmails.size > 0 || config.allowedDomains.size > 0;
  if (
    hasAllowlist &&
    !config.allowedEmails.has(email) &&
    !config.allowedDomains.has(domain)
  ) {
    throw new AuthError("not_allowed");
  }

  return {
    sub,
    email,
    name: sanitizeDisplayName(record.name, email),
    picture: sanitizePictureUrl(record.picture),
  };
}
