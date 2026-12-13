import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  KeyRound,
  ShieldCheck,
} from "lucide-react";

import { GoogleMark } from "@/components/auth/google-mark";
import { LensMark } from "@/components/lens-mark";
import {
  getAuthConfig,
  getOriginFromHeaders,
  getRedirectUri,
} from "@/lib/auth/config";
import { getAuthErrorMessage } from "@/lib/auth/errors";
import { getSession } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/url";
import { checkDatabase } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "Sign in — LegacyLens",
  description: "Sign in to LegacyLens with Google.",
};

function firstValue(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}) {
  const params = await searchParams;
  const next = safeNextPath(firstValue(params.next));
  const errorMessage = getAuthErrorMessage(firstValue(params.error));
  const session = await getSession();

  if (session) redirect(next);

  const config = getAuthConfig();
  const databaseReady = config.ok ? await checkDatabase() : false;
  const origin = getOriginFromHeaders(await headers());
  const redirectUri = getRedirectUri(origin);
  const googleHref = `/api/auth/google?next=${encodeURIComponent(next)}`;

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand">
          <div className="brand-mark">
            <LensMark className="h-[17px] w-[17px] text-[#5eead4]" />
          </div>
          <div>
            <div className="brand-name">
              Legacy<span>Lens</span>
            </div>
            <div className="login-brand-sub">Architecture access</div>
          </div>
        </div>

        <div className="login-kicker">
          <KeyRound size={11} aria-hidden="true" />
          Google sign-in
        </div>

        <h1 id="login-title" className="login-title">
          Sign in to explore the graph.
        </h1>
        <p className="login-copy">
          LegacyLens uses Google to verify who you are. Analysis still runs
          deterministically on the server, and your Google password is never
          shared with LegacyLens.
        </p>

        {errorMessage ? (
          <div className="login-error" role="alert">
            <AlertTriangle size={13} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {config.ok ? (
          databaseReady ? (
            <a className="google-button" href={googleHref}>
              <GoogleMark className="h-5 w-5 shrink-0" />
              <span>Continue with Google</span>
              <ArrowRight size={15} aria-hidden="true" />
            </a>
          ) : (
            <div className="login-setup">
              <div className="login-setup-title">
                <AlertTriangle size={13} aria-hidden="true" />
                Authentication database unavailable
              </div>
              <p>
                LegacyLens could not reach the session database. Check{" "}
                <code>DATABASE_URL</code>, make sure PostgreSQL is running,
                then apply the schema:
              </p>
              <code className="login-code">npm run db:setup</code>
              <p className="login-setup-note">
                Reload this page after fixing the connection.
              </p>
            </div>
          )
        ) : (
          <div className="login-setup">
            <div className="login-setup-title">
              <AlertTriangle size={13} aria-hidden="true" />
              Google OAuth is not configured
            </div>
            <p>
              Add or fix these variables in your server environment (use{" "}
              <code>.env.local</code> for local development), then restart the
              server:
            </p>
            <ul>
              {config.missing.map((name) => (
                <li key={name}>
                  <code>{name}</code>
                </li>
              ))}
            </ul>
            <p>Use this exact authorized redirect URI in Google Cloud:</p>
            <code className="login-code">{redirectUri}</code>
            <p className="login-setup-note">
              Full setup instructions are in{" "}
              <code>docs/AUTHENTICATION.md</code>.
            </p>
          </div>
        )}

        <div className="login-meta">
          <span>
            <ShieldCheck size={11} aria-hidden="true" />
            Google tokens are not stored
          </span>
          <span>OAuth 2.0 + PKCE</span>
        </div>
      </section>

      <p className="login-foot">
        Only your Google profile and session metadata are stored.
      </p>
    </main>
  );
}
