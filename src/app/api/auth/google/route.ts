import { NextResponse, type NextRequest } from "next/server";

import {
  getAuthConfig,
  getRedirectUri,
  getRequestOrigin,
  isSecureOrigin,
} from "@/lib/auth/config";
import { buildGoogleAuthorizationUrl } from "@/lib/auth/oauth";
import {
  createOAuthState,
  OAUTH_COOKIE_PATH,
  OAUTH_STATE_TTL_SECONDS,
} from "@/lib/auth/oauth-state";
import { getSession } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/url";
import { checkDatabase } from "@/lib/db/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  const origin = getRequestOrigin(request);
  const configResult = getAuthConfig();

  if (!configResult.ok) {
    const response = NextResponse.redirect(
      new URL(
        `/login?error=configuration&next=${encodeURIComponent(next)}`,
        origin,
      ),
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  if (!(await checkDatabase())) {
    const response = NextResponse.redirect(
      new URL(
        `/login?error=database&next=${encodeURIComponent(next)}`,
        origin,
      ),
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const session = await getSession();
  if (session) {
    const response = NextResponse.redirect(new URL(next, origin));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const redirectUri = getRedirectUri(origin);
  const oauth = createOAuthState({
    next,
    redirectUri,
    secret: configResult.config.sessionSecret,
  });
  const authorizationUrl = buildGoogleAuthorizationUrl(configResult.config, {
    redirectUri,
    state: oauth.state,
    codeChallenge: oauth.codeChallenge,
  });

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set({
    name: oauth.cookieName,
    value: oauth.cookieValue,
    httpOnly: true,
    secure: isSecureOrigin(origin),
    sameSite: "lax",
    path: OAUTH_COOKIE_PATH,
    maxAge: OAUTH_STATE_TTL_SECONDS,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
