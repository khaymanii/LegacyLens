# Database

LegacyLens uses PostgreSQL for Google user records and server-side sessions. Repository source code, analysis results, and source previews are never written to the database.

## Local development

The repository includes a Compose service with development-only credentials. It publishes PostgreSQL on host port **55432** so it can coexist with a local PostgreSQL server already using 5432.

```bash
docker compose up -d
npm run db:setup
```

`.env.example` already points at it:

```dotenv
DATABASE_URL=postgres://legacylens:legacylens@localhost:55432/legacylens
```

The credentials are intentionally simple and are only appropriate for local development. To use an existing PostgreSQL server, replace `DATABASE_URL` with your own connection string and run `npm run db:setup` once.

`npm run db:setup` reads `.env.local`. For a hosted database where the environment is provided by the platform, run the script directly:

```bash
DATABASE_URL=postgres://user:password@host:5432/database node scripts/db-setup.mjs
```

The schema script is idempotent and uses `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`.

## Schema

```sql
CREATE TABLE users (
  id uuid PRIMARY KEY,
  google_sub text NOT NULL UNIQUE,
  email text NOT NULL,
  name text NOT NULL,
  picture text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
```

`google_sub` is Google's stable account identifier. Signing in again updates the email, display name, avatar, `updated_at`, and `last_login_at` in place.

`ON DELETE CASCADE` removes every session when its user row is deleted.

## Session lifecycle

1. The OAuth callback verifies the Google profile and allowlists.
2. The user is upserted by `google_sub`.
3. A random 256-bit session token is generated.
4. Only `SHA-256(token)` is inserted into `sessions.token_hash`.
5. The raw token is sent to the browser in the `legacylens_session` cookie.
6. On each request, the server hashes the cookie value and joins `sessions` to `users`, requiring `expires_at > now()`.
7. Signing out deletes the matching session row and clears the cookie.

The session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` when the effective origin is HTTPS. Its lifetime and the database `expires_at` are both seven days.

Expired rows are deleted opportunistically when a new session is created. The `sessions_expires_at_idx` index keeps that cleanup cheap. If the cleanup query fails, sign-in still proceeds as long as the insert succeeds.

## Security properties

- A leaked database does not directly expose usable browser sessions because only token hashes are stored.
- Session tokens are random and are never derived from profile data.
- Sessions are server-side records. Deleting a row revokes that browser immediately.
- Multiple devices create independent sessions. Signing out one device does not sign out the others.
- Rotating a user's session is as simple as deleting their rows:
  ```sql
  DELETE FROM sessions WHERE user_id = '<user-uuid>';
  ```
- The application never stores Google access tokens or refresh tokens.
- Sessions do not authorize repository data beyond the application's public-repository features.

## Connection behavior

The `pg` pool is a process-wide singleton so Next.js hot reload does not create a new pool on every edit.

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Required | `postgres://` or `postgresql://` connection string. URL-encode special characters in passwords. |
| `DATABASE_SSL` | `false` | Set `true` to enable TLS when it is not enabled by the URL. |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | `true` | Disable only for a provider with a CA your Node runtime does not trust. |
| `DATABASE_POOL_MAX` | `10` | Maximum pool connections per application process. |

Hosted providers commonly need TLS. Use either:

```dotenv
DATABASE_URL=postgres://user:password@host:5432/database?sslmode=require
```

or:

```dotenv
DATABASE_SSL=true
```

Connections have a 5-second connection timeout and a 5-second statement timeout. Increase `DATABASE_POOL_MAX` only after checking the provider's connection limit and the number of application instances.

## Failure behavior

| Case | Behavior |
| --- | --- |
| `DATABASE_URL` missing or not PostgreSQL | Configuration is reported as incomplete; `/login` lists `DATABASE_URL` in the setup panel. |
| Database unreachable | `/login` shows an authentication-database panel; the Google button is withheld. API requests with a session return 401 because the session cannot be verified. |
| Schema not applied | The login health check fails and the same setup panel points at `npm run db:setup`. |
| Database fails during the OAuth callback | The callback returns `/login?error=database` without exposing driver details. |
| Expired or deleted session | The row no longer matches; the user is treated as signed out. |
| Database fails during sign-out | The browser cookie is still cleared locally; the server row expires later or can be deleted administratively. |
| Pool connection drops while idle | The pool error handler logs it; the next query obtains a new connection. |

## Operations

- Apply `npm run db:setup` after schema changes and before starting a new deployment.
- Back up the `users` and `sessions` tables with the rest of the application database.
- To invalidate every session, truncate `sessions`:
  ```sql
  TRUNCATE sessions;
  ```
- To remove inactive users and their sessions:
  ```sql
  DELETE FROM users WHERE last_login_at < now() - interval '90 days';
  ```
- `AUTH_SECRET` is still required to encrypt short-lived OAuth state. Rotating it invalidates in-progress sign-ins, while existing database sessions remain valid until expiry.
- User deletion, account merging, roles, teams, and audit logs are not implemented.
