import { describe, expect, it } from "vitest";

import {
  loadPathAliases,
  normalizeRepoPath,
  resolveImport,
  type ResolverContext,
} from "../analyzer/resolve-import";

function createFiles(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries));
}

function createContext(
  entries: Record<string, string>,
  aliases: ResolverContext["aliases"] = { baseUrl: "", paths: {} },
): ResolverContext {
  return { files: createFiles(entries), aliases };
}

describe("normalizeRepoPath", () => {
  it("normalizes relative segments", () => {
    expect(normalizeRepoPath("./src/./lib/../index.ts")).toBe("src/index.ts");
  });

  it("rejects paths that escape the repository", () => {
    expect(normalizeRepoPath("../outside.ts")).toBeNull();
    expect(normalizeRepoPath("src/../../outside.ts")).toBeNull();
    expect(normalizeRepoPath("/absolute.ts")).toBeNull();
    expect(normalizeRepoPath(".")).toBeNull();
  });

  it("converts windows separators", () => {
    expect(normalizeRepoPath("src\\lib\\util.ts")).toBe("src/lib/util.ts");
  });
});

describe("resolveImport", () => {
  const entries = {
    "src/index.ts": "",
    "src/lib/util.ts": "",
    "src/lib/index.ts": "",
    "src/components/Button.tsx": "",
    "src/styles/theme.css": "",
    "data/config.json": "",
    "src/lib/util.test.ts": "",
  };

  it("resolves relative modules without an extension", () => {
    const context = createContext(entries);

    expect(resolveImport("./lib/util", "src/index.ts", context)).toBe(
      "src/lib/util.ts",
    );
  });

  it("resolves directory index files", () => {
    const context = createContext(entries);

    expect(resolveImport("./lib", "src/index.ts", context)).toBe(
      "src/lib/index.ts",
    );
  });

  it("substitutes emitted JavaScript extensions for TypeScript sources", () => {
    const context = createContext(entries);

    expect(resolveImport("../components/Button.js", "src/lib/util.ts", context)).toBe(
      "src/components/Button.tsx",
    );
  });

  it("resolves asset imports and strips query parameters", () => {
    const context = createContext(entries);

    expect(resolveImport("./styles/theme.css?inline", "src/index.ts", context)).toBe(
      "src/styles/theme.css",
    );
  });

  it("resolves wildcard path aliases", () => {
    const context = createContext(entries, {
      baseUrl: "",
      paths: { "@/*": ["src/*"] },
    });

    expect(resolveImport("@/components/Button", "src/index.ts", context)).toBe(
      "src/components/Button.tsx",
    );
  });

  it("prefers the most specific alias pattern", () => {
    const context = createContext(entries, {
      baseUrl: "",
      paths: {
        "@/*": ["src/*"],
        "@/components/*": ["src/lib/*"],
      },
    });

    expect(resolveImport("@/components/util", "src/index.ts", context)).toBe(
      "src/lib/util.ts",
    );
  });

  it("resolves baseUrl imports", () => {
    const context = createContext(entries, { baseUrl: "src", paths: {} });

    expect(resolveImport("components/Button", "src/index.ts", context)).toBe(
      "src/components/Button.tsx",
    );
  });

  it("ignores package and node builtin imports", () => {
    const context = createContext(entries);

    expect(resolveImport("react", "src/index.ts", context)).toBeNull();
    expect(resolveImport("node:fs", "src/index.ts", context)).toBeNull();
    expect(resolveImport("@scope/package", "src/index.ts", context)).toBeNull();
  });

  it("ignores imports that leave the repository", () => {
    const context = createContext(entries);

    expect(resolveImport("../../outside", "src/index.ts", context)).toBeNull();
  });
});

describe("loadPathAliases", () => {
  it("reads baseUrl and paths from tsconfig.json", () => {
    const files = createFiles({
      "tsconfig.json": JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "~/*": ["src/*"], "@shared/*": ["./packages/shared/src/*"] },
        },
      }),
    });

    expect(loadPathAliases(files)).toEqual({
      baseUrl: "",
      paths: {
        "~/*": ["src/*"],
        "@shared/*": ["./packages/shared/src/*"],
      },
    });
  });

  it("falls back to jsconfig.json", () => {
    const files = createFiles({
      "jsconfig.json": JSON.stringify({
        compilerOptions: { baseUrl: "src" },
      }),
    });

    expect(loadPathAliases(files)).toEqual({ baseUrl: "src", paths: {} });
  });

  it("returns empty aliases for missing or malformed configs", () => {
    expect(loadPathAliases(createFiles({}))).toEqual({ baseUrl: "", paths: {} });
    expect(
      loadPathAliases(createFiles({ "tsconfig.json": "{ not valid json" })),
    ).toEqual({ baseUrl: "", paths: {} });
  });
});
