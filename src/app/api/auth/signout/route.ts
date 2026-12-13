import { NextResponse, type NextRequest } from "next/server";

import {
  getRequestOrigin,
  isSecureOrigin,
} from "@/lib/auth/config";
import {
  OAUTH_COOKIE_PATH,
  OAUTH_COOKIE_PREFIX,
} from "@/lib/auth/oauth-state";
import { deleteSession } from "@/lib/auth/session";
import {
  expiredSessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const origin = getRequestOrigin(request);
  const requestOrigin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");

  if (
    (requestOrigin && requestOrigin !== origin) ||
    (!requestOrigin && fetchSite === "cross-site")
  ) {
    const response = NextResponse.json(
      {
        error: {
          code: "invalid_origin",
          message: "The sign-out request was rejected.",
        },
      },
      { status: 403 },
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  await deleteSession(request.cookies.get(SESSION_COOKIE)?.value);

  const response = NextResponse.redirect(new URL("/login", origin), 303);
  response.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    ...expiredSessionCookieOptions(origin),
  });

  for (const cookie of request.cookies.getAll()) {
    if (!cookie.name.startsWith(OAUTH_COOKIE_PREFIX)) continue;
    response.cookies.set({
      name: cookie.name,
      value: "",
      httpOnly: true,
      secure: isSecureOrigin(origin),
      sameSite: "lax",
      path: OAUTH_COOKIE_PATH,
      maxAge: 0,
    });
  }

  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function GET(): Response {
  return new Response("Use POST to sign out.", {
    status: 405,
    headers: {
      Allow: "POST",
      "Cache-Control": "no-store",
    },
  });
}
