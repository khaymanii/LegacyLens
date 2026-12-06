# Supported files

LegacyLens targets JavaScript and TypeScript repositories. This page describes exactly what enters the graph and what does not.

## Parsed source files

These extensions are parsed with the TypeScript compiler API. They become graph nodes and their import-like statements become edges.

| Extension | Language | Notes |
| --- | --- | --- |
| `.ts`, `.mts`, `.cts` | TypeScript | Type-only imports are included. |
| `.tsx` | TSX | JSX/TSX script kind. |
| `.js`, `.mjs`, `.cjs` | JavaScript | CommonJS and ESM syntax; JSX is best parsed from `.jsx`/`.tsx` files. |
| `.jsx` | JSX | JSX script kind. |

No type checking, transpilation, or execution occurs. The parser is intentionally tolerant so partially broken files still contribute what can be read.

## Asset nodes

| Extension | Language |
| --- | --- |
| `.json` | JSON |
| `.css` | CSS |
| `.scss`, `.sass` | SCSS |

Assets do **not** get parsed for their own dependencies. They appear as nodes only when a source file imports them (for example `import "./styles.css"` or `import data from "./data.json"`). This keeps asset-to-asset noise out of the graph while still showing where styles and data are used.

## Import syntax extracted

- `import x from "./module"`
- `import "./side-effect.css"`
- `export { x } from "./module"` and `export * from "./module"`
- `require("./module")`
- `import("./module")` (dynamic import)
- `import type { T } from "./module"`
- `import x = require("./module")`

Only string-literal specifiers are resolved. Computed specifiers such as `` require(`./${name}`) `` are counted as external and do not create edges.

## Resolution rules

| Import | Resolution |
| --- | --- |
| `./util` | Relative to the importing file, with extension probing. |
| `./util.js` | Substitutes `.ts`, `.tsx`, `.js`, `.jsx` (and matching variants for `.mjs`/`.cjs`). |
| `./components` | Falls back to `components/index.*`. |
| `@/components/Button` | Uses `compilerOptions.paths` from `tsconfig.json` or `jsconfig.json`. |
| `components/Button` | Uses `compilerOptions.baseUrl` when configured. |
| `./styles.css?inline` | Query strings and fragments are stripped before resolution. |
| `react`, `node:fs`, `@scope/pkg` | Treated as external; no edge is created. |
| `../outside` | Rejected when it escapes the repository root. |

`tsconfig.json` `extends` chains are not followed; only the root config file is read. See [Limitations](LIMITATIONS.md).

## Entry-point detection

A file is marked as an entry point when:

- a `package.json` `main`, `module`, `source`, or `browser` field points at it (or its extensionless form), or
- its stem is `index`, `main`, `app`, `server`, `client`, `page`, `layout`, or `route` and it is shallow enough (top-level, or inside `src`, `app`, `pages`, `server`, or `client`).

## Excluded paths

Directories:

```text
node_modules  .git        .next       .nuxt       .svelte-kit
.output       .turbo      .cache      .parcel-cache .vercel
dist          build       out         coverage    vendor
__snapshots__ storybook-static        tmp         temp
```

Files:

```text
*.min.js  *.min.css  *.bundle.js  *.bundle.css  *.map
*.generated.*  *.d.ts  package-lock.json  pnpm-lock.yaml  yarn.lock
```

## Detected but not analyzed

The following are counted so LegacyLens can warn you that part of the repository is invisible to the graph:

```text
Python, Go, Rust, Java, Kotlin, Ruby, PHP, C#, C/C++, Swift,
Scala, Clojure, Elixir, Erlang, Lua, R, Julia, Dart,
Vue, Svelte, Astro, HTML, shell scripts, SQL
```

Binary files and archives are skipped silently. If a repository has no supported JavaScript/TypeScript/asset files at all, analysis fails with a clear “no analyzable source files” message.
