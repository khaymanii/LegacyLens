# Google authentication

LegacyLens uses Google OAuth 2.0 with PKCE and PostgreSQL-backed sessions. A successful sign-in upserts the user's Google subject, verified email, display name, and avatar URL, then creates a server-side session. The browser receives only an opaque, HTTP-only session token; the database stores its SHA-256 hash. Google access and refresh tokens are never stored or sent to the browser.

## 1. Create the Google OAuth client

1. Open the [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Create or select a project, then configure the OAuth consent screen.
3. Create an **OAuth client ID** of type **Web application**.
4. Add these **Authorized redirect URIs**:
   - Local development: `http://localhost:3000/api/auth/google/callback`
   - Production: `https://your-domain.example/api/auth/google/callback`
5. Copy the client ID and client secret.

The redirect URI must match exactly, including the scheme, host, port, and path. A mismatch is rejected by Google before LegacyLens receives a callback.

## 2. Configure the environment

Add the values to `.env.local`:

```dotenv
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
DATABASE_URL=postgres://user:password@host:5432/legacylens
AUTH_SECRET=a-random-value-with-at-least-32-characters

# Recommended in production, especially behind a proxy or custom domain.
# Must be an origin only: no path, query, hash, or credentials.
AUTH_URL=https://your-domain.example
```

Generate `AUTH_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Create the database schema once per environment:

```bash
npm run db:setup
```

The command reads `.env.local`. For a hosted environment, run `node scripts/db-setup.mjs` with `DATABASE_URL` already exported. Local Docker setup and schema details are in [Database](DATABASE.md).

Restart `npm run dev` or `npm start` after changing environment variables. Never commit `.env.local`.

## 3. Optional access allowlists

By default, any verified Google account can sign in. To restrict access:

```dotenv
# Only these exact addresses.
AUTH_ALLOWED_EMAILS=you@example.com,teammate@example.com

# Or allow everyone at one or more domains.
AUTH_ALLOWED_DOMAINS=example.com,contractor.example
```

If either allowlist is set, an account must match one of the entries. Email addresses are compared case-insensitively. Domains are matched against the verified email domain.

## 4. Verify the setup

1. Open <http://localhost:3000>; unauthenticated visitors are redirected to `/login`.
2. Click **Continue with Google**.
3. After consent, you should return to the graph with your avatar in the top-right menu.
4. Sign out from the avatar menu; the session row is deleted, the cookie is cleared, and you return to `/login`.
5. Requests to `/api/analyze` or `/api/source` without a session return HTTP 401.
6. Confirm the session row exists and sign-out removes it:
   ```sql
   SELECT id, user_id, created_at, expires_at FROM sessions;
   ```

Run the automated checks with:

```bash
npm test
npm run typecheck
npm run build
```

## Security behavior and edge cases

| Case | Behavior |
| --- | --- |
| Missing or invalid environment variables | `/login` shows a setup panel with the missing variable names and the exact redirect URI instead of crashing. |
| `DATABASE_URL` missing or invalid | The setup panel lists `DATABASE_URL`; no Google button is shown. |
| Database unreachable or schema not applied | `/login` shows an authentication-database panel with the `npm run db:setup` command and withholds the Google button. |
| Database fails during OAuth callback | The callback redirects to `/login?error=database`; driver details are logged server-side only. |
| Malformed allowlist or `AUTH_URL` with a path/query | Treated as a configuration error and listed in the setup panel; the app does not silently fall back to an open allowlist. |
| User cancels Google consent | Returns to `/login?error=access_denied` with a recoverable message. |
| Missing, expired, reused, or tampered state cookie | Rejected as `invalid_state`; the state cookie is cleared. Cookies must be enabled. |
| Multiple sign-in tabs | Each attempt gets its own short-lived, nonce-named state cookie, so concurrent tabs do not overwrite each other. |
| CSRF on the callback | State is random, stored in an encrypted HTTP-only cookie, checked in constant time, and sent with PKCE. |
| Open redirect via `next` | Post-login paths must be local; absolute URLs, protocol-relative paths, backslashes, control characters, `/login`, and `/api` paths fall back to `/`. |
| Token exchange or profile request failure | Returns a mapped error (`token_exchange` or `profile_fetch`); no token values are logged or returned. |
| Google email not verified | Sign-in is rejected with `email_unverified`. |
| Account not on an allowlist | Sign-in is rejected with `not_allowed`. |
| Malformed Google profile | Rejected as `profile_invalid`; subject, email, name, and avatar are normalized and length-limited. |
| Session tampering or unknown token | The hash does not match a row, so the session is treated as signed out and the user returns to `/login`. |
| Session expiry | Sessions last **7 days** in both the cookie and PostgreSQL. API calls return 401 and the browser is redirected to sign in again. |
| Sign-out CSRF | Sign-out is POST-only and checks the request origin (or `Sec-Fetch-Site`). |
| Session revocation | Sessions are server-side rows, so signing out the current browser deletes its row immediately. Delete other rows for a user, or `TRUNCATE sessions`, to revoke other devices. |
| HTTPS | Session and state cookies use `Secure` whenever the effective origin is HTTPS. `AUTH_URL` should be set in production. |

## What is stored

The `legacylens_session` cookie contains only a random 256-bit session token. It does **not** contain profile fields, Google access tokens, refresh tokens, passwords, repository code, or analysis results. The cookie is HTTP-only, `SameSite=Lax`, and `Secure` on HTTPS.

PostgreSQL stores:

- `users.google_sub` — Google's stable account identifier
- `users.email` — verified email address
- `users.name` — display name
- `users.picture` — Google-hosted avatar URL, if available
- `users.created_at`, `users.updated_at`, and `users.last_login_at`
- `sessions.token_hash`, `sessions.created_at`, and `sessions.expires_at`

The raw session token and Google OAuth tokens are never stored. See [Database](DATABASE.md) for the schema and operational queries.

## Limitations

- There are no roles, teams, sharing, audit logs, or account-management screens.
- Sessions are per device. Signing out one browser does not sign out other browsers; delete the user's session rows to revoke all of them.
- Revoking access in Google does not immediately invalidate an existing LegacyLens session; it expires after 7 days or when its database row is deleted.
- A user must have cookies enabled. Blocking the state cookie prevents the OAuth callback from completing.
- Google OAuth and PostgreSQL availability are both required at sign-in. Existing sessions also require the database to verify the token.
- LegacyLens does not call Google APIs after sign-in, so Google access tokens are not needed for analysis.
