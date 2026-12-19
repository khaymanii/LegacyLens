# LegacyLens

**See your codebase differently.** LegacyLens turns any public GitHub repository into an interactive 3D dependency graph you can rotate, filter, search, and inspect — without cloning, building, or running the project.

Paste a repository URL, watch deterministic analysis stream in, then explore how files actually depend on each other. Every edge comes from the source code itself: LegacyLens parses imports with the TypeScript compiler API and never invents relationships.

> LegacyLens is an MVP focused on JavaScript and TypeScript repositories. See [Supported files](docs/SUPPORTED-FILES.md) and [Limitations](docs/LIMITATIONS.md) before pointing it at a large or polyglot repository.

## Highlights

- **Real dependency graphs** — `import`, `export … from`, `require()`, dynamic `import()`, `import type`, and `import x = require()` are extracted with the TypeScript compiler API.
- **No AI, no guessing** — analysis is deterministic and runs server-side; there are no model calls or fabricated edges.
- **Google-authenticated access** — OAuth 2.0 with PKCE, PostgreSQL-backed HTTP-only sessions, optional email/domain allowlists, and a clear setup screen when credentials or the database are missing.
- **3D explorer** — orbit, pan, zoom, select files, highlight dependencies and dependents, focus the camera, and auto-orbit.
- **Developer-tool UI** — language filters, fuzzy search, entry-point and module grouping, connection stats, and keyboard shortcuts.
- **Read-only source inspector** — syntax-highlighted preview fetched on demand from GitHub, plus one-click navigation across dependencies and dependents.
- **Honest progress** — NDJSON streaming reports each real stage (metadata, download, extraction, parsing, graphing) instead of a fake spinner.
- **Bounded by design** — archive, file, parse, and graph limits keep one request from exhausting the server.

## Requirements

- Node.js **20.9 or newer** (Next.js 16 requirement)
- npm 10+
- PostgreSQL **14 or newer**, or Docker for the included local Compose service
- A modern browser with WebGL 2
- A Google OAuth **Web application** client (see [Google authentication](docs/AUTHENTICATION.md))

## Quick start

```bash
npm install
cp .env.example .env.local
# Fill in GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and AUTH_SECRET.
# For the Docker Compose database below, set:
# DATABASE_URL=postgres://legacylens:legacylens@localhost:55432/legacylens

docker compose up -d   # start local PostgreSQL; skip if you have your own
npm run db:setup       # create the users and sessions tables

# Full Google Cloud setup: docs/AUTHENTICATION.md
npm run dev
```

Open <http://localhost:3000> and paste a repository URL, for example:

```text
https://github.com/expressjs/express
```

LegacyLens requires Google sign-in. A GitHub token is optional; it only raises GitHub's API rate limit and is recommended for repeated analyses. If authentication is not configured yet, `/login` shows exactly which environment variables are missing.

```bash
npm test        # Vitest unit tests
npm run build   # production build
npm start       # serve the production build
```

## Configuration

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Yes | — | Google OAuth web client ID. |
| `GOOGLE_CLIENT_SECRET` | Yes | — | Google OAuth web client secret. Server-only. |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string for users and sessions. Append `?sslmode=require` for hosted providers that require TLS. |
| `AUTH_SECRET` | Yes | — | Random value of 32+ characters used to encrypt short-lived OAuth state. |
| `DATABASE_SSL` | No | `false` | Set to `true` to enable TLS when it is not already enabled by `sslmode`. |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | No | `true` | Set to `false` only for a provider whose CA is not in the trust store. |
| `DATABASE_POOL_MAX` | No | `10` | Maximum PostgreSQL pool connections per server process. |
| `AUTH_URL` | No | Request origin | Canonical public origin. Set this in production, especially behind a proxy or custom domain. |
| `AUTH_ALLOWED_EMAILS` | No | — | Comma-separated exact email allowlist. When set, only matching accounts can sign in. |
| `AUTH_ALLOWED_DOMAINS` | No | — | Comma-separated email domain allowlist. When set, only matching accounts can sign in. |
| `GITHUB_TOKEN` | No | — | Raises the GitHub API/raw-content rate limit. No scopes are needed for public repositories. |
| `LEGACYLENS_MAX_ARCHIVE_MB` | No | `60` | Maximum repository ZIP size accepted from GitHub. |

Copy `.env.example` to `.env.local` and fill in values. Never commit real tokens or `AUTH_SECRET`.

### Google authentication

LegacyLens uses Google OAuth 2.0 with PKCE and an opaque, HTTP-only session cookie. Users and sessions are stored in PostgreSQL; the browser cookie contains only a random session token, and only its SHA-256 hash is stored in the database. Google access and refresh tokens are never stored. Sessions last seven days, and signing out deletes the session row so other devices remain unaffected while the current session is revoked server-side.

The full setup, redirect URI, allowlists, and edge-case behavior are documented in [Google authentication](docs/AUTHENTICATION.md). Schema, operations, and production notes are in [Database](docs/DATABASE.md).

## How analysis works

1. **Validate** the pasted URL locally (supports `owner/repo`, `.git` suffixes, and `/tree/<branch>` links).
2. **Read metadata** from the GitHub REST API, including the default branch.
3. **Download** the branch archive from `codeload.github.com`, unzip it in memory, and skip excluded paths such as `node_modules`, build output, lockfiles, minified bundles, and `.d.ts` files.
4. **Parse** each supported file into a TypeScript AST and collect every import-like construct.
5. **Resolve** specifiers against the repository: relative paths, extension substitution (for example `./button.js` → `button.tsx`), directory `index` files, `tsconfig.json`/`jsconfig.json` `paths`, and `baseUrl`.
6. **Build the graph**, merge duplicate relationships, score nodes when the graph exceeds the node cap, and emit warnings for unsupported or truncated inputs.
7. **Stream progress** back as newline-delimited JSON; the browser renders the graph as soon as the result arrives.

Source previews are fetched separately from `raw.githubusercontent.com` (with an API fallback) only when you open the Source tab. Repository code and analysis results are held in memory for the request/browser session and are not persisted; PostgreSQL stores only account and session metadata.

## Project layout

```text
src/
  app/                     Next.js App Router pages and API routes
    login/page.tsx         Google sign-in screen and setup guidance
    api/analyze/route.ts   Streaming NDJSON analysis endpoint
    api/source/route.ts    Read-only source preview endpoint
    api/auth/              OAuth start, callback, and sign-out routes
  components/
    auth/                  Google button, user menu, account state
    graph/                 3D scene, layout, filters, canvas
    inspector/             File inspector and syntax-highlighted preview
    search/                Command-style file search
    *.tsx                  App shell, navigation, empty/error states
  lib/
    analyzer/              Import parsing, resolver, graph construction
    auth/                  OAuth, PKCE, database sessions, allowlists
    db/                    PostgreSQL pool, schema, and user helpers
    github/                URL parsing, archive download, metadata
    constants.ts           Languages, limits, exclusions
    types.ts               Shared contracts
    utils.ts               Formatting, adjacency, class helpers
  lib/__tests__/           Vitest unit tests
scripts/
  db-setup.mjs             Idempotent schema setup runner
docs/
  AUTHENTICATION.md
  DATABASE.md
  SUPPORTED-FILES.md
  LIMITATIONS.md
```

Key stack: Next.js 16 (App Router), React 19, TypeScript 5.9, Tailwind CSS 4, React Three Fiber + Three.js, Drei, TypeScript Compiler API, fflate, prism-react-renderer, PostgreSQL (`pg`), Vitest.

## Graph behavior

- Node **color** is the file language; node **size** grows with connectivity.
- Nodes are clustered deterministically by first-level folder (with `src/*`, `packages/*`, `apps/*`, and `libs/*` using a second segment).
- Selecting a file dims unrelated nodes and highlights its dependencies (outgoing) and dependents (incoming).
- Search matches file names, full paths, and group labels. `Ctrl/Cmd + K` opens search; `Esc` closes dialogs.
- Filters are language toggles. Empty filter results are recoverable with **Show all**.

## Testing

`npm test` runs the Vitest suite:

- repository URL parsing, including shorthand, `.git`, decoded, and `/tree/` inputs;
- import extraction for static, re-export, CommonJS, dynamic, type-only, and self imports;
- path resolution, extension substitution, aliases, `baseUrl`, and traversal rejection;
- end-to-end graph construction from an in-memory file set (nodes, edges, groups, stats, warnings, progress);
- authentication helpers: opaque session-token generation and hashing, cookie security, PostgreSQL URL validation, OAuth state and PKCE, open-redirect rejection, profile/allowlist validation, and missing-config reporting.

## Limits at a glance

| Limit | Default |
| --- | --- |
| Graph nodes | 420 |
| Parsed source files | 2,200 |
| Archive size | 60 MB |
| Individual file size | 512 KB |
| Uncompressed extraction | 180 MB |
| Files in archive | 60,000 |
| Source preview | 120 KB / 1,400 rendered lines |

Repositories above these limits still load with an explicit warning when possible; the highest-priority files are analyzed first.

## Privacy

- Only **public** GitHub repositories are supported.
- Google sign-in is required. LegacyLens stores the verified email, display name, stable Google subject, Google-hosted avatar, and session metadata in PostgreSQL.
- The session cookie contains only a random token; the database stores its SHA-256 hash, never the raw token. Google access and refresh tokens are never stored.
- There are no analytics or third-party AI services.
- Code is downloaded and analyzed in memory on the server; repository source and analysis results are not written to disk or the database.
- GitHub credentials, the Google client secret, and the database connection string stay in the server environment.

## Contributing

Contributions are welcome — bug reports, documentation fixes, tests, and code. LegacyLens is maintained in the open at [github.com/khaymanii/LegacyLens](https://github.com/khaymanii/LegacyLens); this section is the short version of how to get involved.

### Ways to contribute

- **Report a bug** — open an issue with the steps to reproduce, what you expected vs. what happened, the repository URL you analyzed, and your browser/OS/Node.js versions. For graph problems, name the file and the import you expected to see (or not see).
- **Request a feature** — open an issue describing the problem it solves. For anything larger than a small fix, please discuss it in an issue before writing code so effort isn't duplicated.
- **Fix or build something** — follow the setup and pull-request flow below. Small, focused fixes (docs, tests, typos, small bugs) are welcome without prior discussion.
- **Improve documentation** — setup instructions, the guides in `docs/`, and comments that explain *why* code works the way it does are all valuable contributions.
- **Report a security issue privately** — please do **not** open a public issue for authentication, session, or secret-handling vulnerabilities. Contact the maintainers privately (GitHub security advisories on this repository) so a fix can ship before disclosure.

Before starting work, skim the existing issues and pull requests to avoid duplicating effort.

### Development setup

You need Node.js 20.9+ and npm 10+ (see [Requirements](#requirements)).

1. **Fork and clone** the repository, then install dependencies:

   ```bash
   git clone https://github.com/<your-username>/LegacyLens.git
   cd LegacyLens
   npm install
   ```

2. **Create your environment file** and fill in the required values:

   ```bash
   cp .env.example .env.local   # Windows PowerShell: Copy-Item .env.example .env.local
   ```

   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` (32+ random characters), and `DATABASE_URL` are required. Every variable is documented in [Configuration](#configuration). **Never commit `.env.local` or any real secret.**

3. **Set up Google sign-in for local testing.** LegacyLens requires Google login, so create a Google Cloud **Web application** OAuth client and register this exact redirect URI:

   ```text
   http://localhost:3000/api/auth/google/callback
   ```

   If your OAuth consent screen stays in **Testing** mode, add your own Google account as a test user or sign-in will be rejected. The full walkthrough — consent screen, allowlists (`AUTH_ALLOWED_EMAILS` / `AUTH_ALLOWED_DOMAINS`), and production notes — is in [Google authentication](docs/AUTHENTICATION.md).

4. **Provide a PostgreSQL database** — pick one:

   **Option A: local Docker Compose (fastest)**

   ```bash
   docker compose up -d
   ```
   ```text
   DATABASE_URL=postgres://legacylens:legacylens@localhost:55432/legacylens
   ```
   If host port `55432` is already in use on your machine, change the published port in `docker-compose.yml` **and** the port in `DATABASE_URL` to the same free port.

   **Option B: your own hosted Postgres branch (e.g. Neon)**

   Create a project/branch at [neon.tech](https://neon.tech), copy its connection string, and append `?sslmode=require`:

   ```text
   DATABASE_URL=postgres://<user>:<password>@<host>/<database>?sslmode=require
   ```

   Using a separate branch per contributor or pull request keeps schema experiments from colliding.

   Either way, create the tables once:

   ```bash
   npm run db:setup
   ```

5. **Run the app**:

   ```bash
   npm run dev
   ```

   Open <http://localhost:3000>, sign in with Google, and paste a small public repository (for example `https://github.com/expressjs/express`) to confirm analysis, search, and the source inspector work end to end.

### Making changes

- **Branch naming:** `feat/<short-description>`, `fix/<short-description>`, `docs/<short-description>`, or `test/<short-description>`. Keep each pull request focused on a single concern.
- **Follow the core principle:** LegacyLens never invents relationships. Every graph edge must come from a real import-like construct parsed from source with the TypeScript compiler API — please don't add heuristic or AI-inferred dependencies. If a pattern can't be resolved deterministically, surface it as a warning instead (see [Limitations](docs/LIMITATIONS.md)).
- **Match existing patterns:** server-side analysis and auth logic lives in `src/lib/`, UI in `src/components/`, routes in `src/app/`. Reuse the helpers and types already there rather than introducing parallel abstractions.
- **Add or update tests** for analyzer, resolver, GitHub parsing, and auth changes. Tests live in `src/lib/__tests__/` and run with Vitest.
- **Be careful with auth changes.** OAuth state/PKCE validation, allowlists, session hashing, and `AUTH_URL` handling are security-sensitive; read [Google authentication](docs/AUTHENTICATION.md) first and add test coverage for both the happy path and the rejection path.
- **Public data only:** the analyzer intentionally supports public GitHub repositories only. Don't add features that require private-repo credentials without discussing them in an issue first.

### Pull request process

1. Branch from `main` and make your change.
2. Run the local checks below and make sure they pass.
3. Push your branch to your fork and open a pull request against `main` with:
   - what changed and why,
   - how you tested it (commands you ran; a screenshot or short recording for UI changes),
   - any follow-up issues it relates to (`Fixes #123`).
4. Respond to review feedback with follow-up commits; maintainers may ask for smaller, split-up changes.
5. Use clear commit messages (for example `feat: highlight entry-point dependencies` or `fix: resolve directory index imports`).

### Local checks before opening a PR

```bash
npm test             # Vitest unit tests
npm run typecheck    # TypeScript type check (tsc --noEmit)
npm run build        # production build
```

All three should pass. If `npm run db:setup` or sign-in misbehaves locally, the [Database](docs/DATABASE.md) and [Google authentication](docs/AUTHENTICATION.md) guides cover the common causes (wrong port, missing redirect URI, consent screen still in Testing mode).

Thank you for helping people see their codebases more clearly.

## License

[Apache-2.0](LICENSE)
