# LegacyLens

**See your codebase differently.** LegacyLens turns any public GitHub repository into an interactive 3D dependency graph you can rotate, filter, search, and inspect — without cloning, building, or running the project.

Paste a repository URL, watch deterministic analysis stream in, then explore how files actually depend on each other. Every edge comes from the source code itself: LegacyLens parses imports with the TypeScript compiler API and never invents relationships.

> LegacyLens is an MVP focused on JavaScript and TypeScript repositories. See [Supported files](docs/SUPPORTED-FILES.md) and [Limitations](docs/LIMITATIONS.md) before pointing it at a large or polyglot repository.

## Highlights

- **Real dependency graphs** — `import`, `export … from`, `require()`, dynamic `import()`, `import type`, and `import x = require()` are extracted with the TypeScript compiler API.
- **No AI, no guessing** — analysis is deterministic and runs server-side; there are no model calls or fabricated edges.
- **3D explorer** — orbit, pan, zoom, select files, highlight dependencies and dependents, focus the camera, and auto-orbit.
- **Developer-tool UI** — language filters, fuzzy search, entry-point and module grouping, connection stats, and keyboard shortcuts.
- **Read-only source inspector** — syntax-highlighted preview fetched on demand from GitHub, plus one-click navigation across dependencies and dependents.
- **Honest progress** — NDJSON streaming reports each real stage (metadata, download, extraction, parsing, graphing) instead of a fake spinner.
- **Bounded by design** — archive, file, parse, and graph limits keep one request from exhausting the server.

## Requirements

- Node.js **20.9 or newer** (Next.js 16 requirement)
- npm 10+
- A modern browser with WebGL 2

## Quick start

```bash
npm install
cp .env.example .env.local   # optional
npm run dev
```

Open <http://localhost:3000> and paste a repository URL, for example:

```text
https://github.com/expressjs/express
```

LegacyLens works without a GitHub token. A token only raises GitHub's API rate limit and is recommended for repeated analyses.

```bash
npm test        # Vitest unit tests
npm run build   # production build
npm start       # serve the production build
```

## Configuration

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GITHUB_TOKEN` | No | — | Raises the GitHub API/raw-content rate limit. No scopes are needed for public repositories. |
| `LEGACYLENS_MAX_ARCHIVE_MB` | No | `60` | Maximum repository ZIP size accepted from GitHub. |

Copy `.env.example` to `.env.local` and fill in values. Never commit real tokens.

## How analysis works

1. **Validate** the pasted URL locally (supports `owner/repo`, `.git` suffixes, and `/tree/<branch>` links).
2. **Read metadata** from the GitHub REST API, including the default branch.
3. **Download** the branch archive from `codeload.github.com`, unzip it in memory, and skip excluded paths such as `node_modules`, build output, lockfiles, minified bundles, and `.d.ts` files.
4. **Parse** each supported file into a TypeScript AST and collect every import-like construct.
5. **Resolve** specifiers against the repository: relative paths, extension substitution (for example `./button.js` → `button.tsx`), directory `index` files, `tsconfig.json`/`jsconfig.json` `paths`, and `baseUrl`.
6. **Build the graph**, merge duplicate relationships, score nodes when the graph exceeds the node cap, and emit warnings for unsupported or truncated inputs.
7. **Stream progress** back as newline-delimited JSON; the browser renders the graph as soon as the result arrives.

Source previews are fetched separately from `raw.githubusercontent.com` (with an API fallback) only when you open the Source tab. Analysis results are held in memory for the request/browser session; nothing is persisted.

## Project layout

```text
src/
  app/                     Next.js App Router pages and API routes
    api/analyze/route.ts   Streaming NDJSON analysis endpoint
    api/source/route.ts    Read-only source preview endpoint
  components/
    graph/                 3D scene, layout, filters, canvas
    inspector/             File inspector and syntax-highlighted preview
    search/                Command-style file search
    *.tsx                  App shell, navigation, empty/error states
  lib/
    analyzer/              Import parsing, resolver, graph construction
    github/                URL parsing, archive download, metadata
    constants.ts           Languages, limits, exclusions
    types.ts               Shared contracts
    utils.ts               Formatting, adjacency, class helpers
  lib/__tests__/           Vitest unit tests
docs/
  SUPPORTED-FILES.md
  LIMITATIONS.md
```

Key stack: Next.js 16 (App Router), React 19, TypeScript 5.9, Tailwind CSS 4, React Three Fiber + Three.js, Drei, TypeScript Compiler API, fflate, prism-react-renderer, Vitest.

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
- end-to-end graph construction from an in-memory file set (nodes, edges, groups, stats, warnings, progress).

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
- No accounts, tokens, analytics, or third-party AI services are involved.
- Code is downloaded and analyzed in memory on the server; source text is not written to disk or a database.
- GitHub credentials, if configured, stay in the server environment.

## License

[Apache-2.0](LICENSE)
