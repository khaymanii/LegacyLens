import type { AuthErrorCode } from "./types";

export const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  configuration:
    "Google sign-in is not configured on this server. Add the required environment variables and restart LegacyLens.",
  database:
    "The authentication database is unavailable. Check DATABASE_URL, make sure PostgreSQL is running, and run npm run db:setup.",
  access_denied: "Sign-in was cancelled. You can try again when you are ready.",
  invalid_request:
    "Google sent an incomplete sign-in response. Please try again.",
  invalid_state:
    "This sign-in attempt expired or was already used. Make sure cookies are enabled, then try again.",
  token_exchange:
    "Google could not complete the sign-in exchange. Check the OAuth client configuration and try again.",
  profile_fetch: "Google did not return your profile. Please try again.",
  profile_invalid: "Google returned an invalid profile. Please try again.",
  email_unverified:
    "Your Google email address is not verified. Verify it in your Google account and try again.",
  not_allowed: "This Google account is not allowed to access LegacyLens.",
  session_expired: "Your session expired. Sign in again to continue.",
  auth_failed: "Sign-in failed. Please try again.",
};

export class AuthError extends Error {
  code: AuthErrorCode;

  constructor(code: AuthErrorCode, message = AUTH_ERROR_MESSAGES[code]) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

export function getAuthErrorMessage(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  return (
    AUTH_ERROR_MESSAGES[code as AuthErrorCode] ??
    AUTH_ERROR_MESSAGES.auth_failed
  );
}
