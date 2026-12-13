# Limitations

LegacyLens is an MVP for exploring JavaScript/TypeScript dependency shape. It is deliberately not a build system, bundler, runtime tracer, or type checker. The following constraints are known and intentional.

## Analysis

- **Static analysis only.** Edges come from literal imports in source files. Runtime composition, dependency injection, plugin loading, and dynamically constructed specifiers are invisible.
- **JavaScript and TypeScript only.** Vue, Svelte, and Astro single-file components are warned about but not parsed, even though their `<script>` blocks often contain imports. Python, Go, Rust, and other languages are not analyzed.
- **No type resolution.** Imports that only exist through `tsconfig` type mappings still resolve when `paths`/`baseUrl` are configured, but `extends` chains and project references are not followed.
- **Monorepo workspace packages.** Imports such as `@acme/ui` resolve only when a matching `paths` alias exists. npm/pnpm/yarn workspace protocol resolution is not implemented, so cross-package edges may be missing in some monorepos.
- **No barrel expansion.** If a file imports from an `index.ts` barrel, the edge points at the barrel. LegacyLens does not expand it into the files ultimately re-exported.
- **No type-check errors.** The parser is tolerant and reports only files that could not be parsed at all. TS/JS semantic errors do not block analysis.
- **Branches.** A `/tree/<branch>` URL is used for the archive and metadata; otherwise the repository's default branch is analyzed. LegacyLens does not support tags, commit SHAs, or subdirectory analysis.
- **Public repositories only.** Private repositories, GitHub Enterprise hosts, and authenticated-only content are out of scope.

## Scale and limits

- At most **420 graph nodes**, **2,200 parsed source files**, a **60 MB** archive, **512 KB** per file, **180 MB** uncompressed, and **60,000** archive entries.
- When a repository exceeds a limit, LegacyLens keeps the most connected and highest-priority files and emits a warning. The graph is a sample, not a complete inventory, in that case.
- Analysis happens inside a single request. Serverless platforms with short execution windows or limited memory may time out on very large repositories; raise limits and duration together, or run the production server on a machine with more headroom.
- Source previews are capped at **120 KB** and render at most **1,400 lines**. A notice explains when content is truncated.

## Visual exploration

- The 3D layout is a deterministic clustered layout, not a force simulation. It is fast and stable, but it does not optimize edge lengths like a physics engine.
- Labels are shown for groups and a limited number of prominent nodes to keep the scene readable; zoom or search for exact files.
- Very large graphs remain usable but are visually dense. Filters and search are the intended way to narrow them.
- WebGL 2 is required. Browsers without it fall back to an explanatory state rather than a 2D graph.

## Product scope

- Google sign-in is required. There are no saved graphs, roles, teams, sharing, collaboration, billing, or repository persistence. Reloading the page clears the current graph.
- Users and sessions are stored in PostgreSQL. Sessions last **7 days**; signing out deletes the current session row, while other devices keep their own sessions. Delete a user's rows to revoke all of them. See [Google authentication](AUTHENTICATION.md) and [Database](DATABASE.md).
- Sign-in and session validation require PostgreSQL. If the database is unavailable, `/login` shows a database setup panel and existing sessions cannot be verified.
- Users must allow cookies for the OAuth state cookie and session. Blocking cookies prevents sign-in.
- No runtime tracing, profiling, test coverage overlay, or 3D city/building metaphors.
- No AI-generated summaries or recommendations. Every relationship must be traceable to a parsed import.
- Source preview is **read-only**. Editing, committing, and pull requests are not supported.
- GitHub API and raw-content rate limits apply. `GITHUB_TOKEN` raises them but is optional.
- Analysis results and source previews are cached in memory only and disappear when the server or browser session ends.

## Accessibility and input

- The graph is primarily mouse/touch driven: drag to orbit, wheel/pinch to zoom, right-drag or two-finger drag to pan. Keyboard shortcuts cover search and closing panels, not full graph traversal.
- On narrow screens the filter panel becomes a drawer and the inspector overlays the scene; the experience is optimized for desktop developer workflows.
