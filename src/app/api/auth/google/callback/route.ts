import { NextResponse, type NextRequest } from "next/server";

import {
  getAuthConfig,
  getRequestOrigin,
  isSecureOrigin,
} from "@/lib/auth/config";
import { AuthError } from "@/lib/auth/errors";
import {
  createUserFromGoogleProfile,
  exchangeGoogleCode,
  fetchGoogleProfile,
} from "@/lib/auth/oauth";
import {
  OAUTH_COOKIE_PATH,
  oauthCookieName,
  readOAuthState,
  verifyOAuthState,
} from "@/lib/auth/oauth-state";
import { createSessionForUser } from "@/lib/auth/session";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth/session-cookie";
import type { AuthErrorCode } from "@/lib/auth/types";
import { safeNextPath } from "@/lib/auth/url";
import { checkDatabase, DatabaseError } from "@/lib/db/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = getRequestOrigin(request);
  const configResult = getAuthConfig();

  if (!configResult.ok) {
    return loginRedirect(origin, "/", "configuration");
  }

  const params = request.nextUrl.searchParams;
  const state = params.get("state") ?? "";
  const cookieName = oauthCookieName(state);
  const cookieValue = cookieName
    ? request.cookies.get(cookieName)?.value
    : undefined;
  const oauth = cookieValue
    ? readOAuthState(cookieValue, configResult.config.sessionSecret)
    : null;
  const next = safeNextPath(oauth?.next);

  const fail = (
    code: AuthErrorCode,
    target: string = next,
  ): NextResponse => {
    const response = loginRedirect(origin, target, code);
    clearStateCookie(response, cookieName, origin);
    return response;
  };

  const googleError = params.get("error");
  if (googleError) {
    return fail(
      googleError === "access_denied" ? "access_denied" : "auth_failed",
    );
  }

  if (!state || !cookieValue || !oauth || !verifyOAuthState(state, oauth)) {
    return fail("invalid_state", "/");
  }

  const code = params.get("code");
  if (!code) return fail("invalid_request", next);
  if (!(await checkDatabase())) return fail("database", next);

  try {
    const { accessToken } = await exchangeGoogleCode({
      code,
      codeVerifier: oauth.verifier,
      redirectUri: oauth.redirectUri,
      config: configResult.config,
    });
    const profile = await fetchGoogleProfile(accessToken);
    const user = createUserFromGoogleProfile(profile, configResult.config);
    const { token } = await createSessionForUser(user);

    const response = NextResponse.redirect(new URL(next, origin));
    response.cookies.set({
      name: SESSION_COOKIE,
      value: token,
      ...sessionCookieOptions(origin),
    });
    clearStateCookie(response, cookieName, origin);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    const code =
      error instanceof AuthError
        ? error.code
        : error instanceof DatabaseError
          ? "database"
          : "auth_failed";
    if (!(error instanceof AuthError) && !(error instanceof DatabaseError)) {
      console.error("[legacylens] unexpected Google auth error", error);
    }
    return fail(code, next);
  }
}

function loginRedirect(
  origin: string,
  next: string,
  code: AuthErrorCode,
): NextResponse {
  const response = NextResponse.redirect(
    new URL(`/login?error=${code}&next=${encodeURIComponent(next)}`, origin),
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function clearStateCookie(
  response: NextResponse,
  cookieName: string | null,
  origin: string,
): void {
  if (!cookieName) return;
  response.cookies.set({
    name: cookieName,
    value: "",
    httpOnly: true,
    secure: isSecureOrigin(origin),
    sameSite: "lax",
    path: OAUTH_COOKIE_PATH,
    maxAge: 0,
  });
}
