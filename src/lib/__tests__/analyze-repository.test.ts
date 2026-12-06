import { describe, expect, it, vi } from "vitest";

import { analyzeFileSet } from "../analyzer/analyze-repository";
import type { FetchedRepository } from "../github/fetch-repository";
import type { RepositoryInfo } from "../types";

const repository: RepositoryInfo = {
  owner: "acme",
  name: "widgets",
  fullName: "acme/widgets",
  url: "https://github.com/acme/widgets",
  description: "Test fixture",
  defaultBranch: "main",
  stars: 10,
  forks: 2,
  primaryLanguage: "TypeScript",
  license: "MIT",
  avatarUrl: null,
  updatedAt: null,
};

function createFetched(
  files: Record<string, string>,
  overrides: Partial<FetchedRepository> = {},
): FetchedRepository {
  return {
    files: new Map(Object.entries(files)),
    archiveBytes: 2048,
    skippedLargeFiles: 0,
    unsupportedFiles: 0,
    totalFiles: Object.keys(files).length,
    ...overrides,
  };
}

describe("analyzeFileSet", () => {
  it("builds nodes, edges, groups, and stats from resolved imports", async () => {
    const fetched = createFetched(
      {
        "package.json": JSON.stringify({ main: "src/index.js" }),
        "src/index.ts": `
          import { add } from "./math";
          import "./styles.css";
        `,
        "src/math.ts": `export function add(a: number, b: number) { return a + b; }`,
        "src/styles.css": `body { margin: 0; }`,
      },
      { unsupportedFiles: 1, totalFiles: 5 },
    );

    const result = await analyzeFileSet({ repository, fetched });

    expect(result.nodes.map((node) => node.path)).toEqual([
      "src/index.ts",
      "src/math.ts",
      "src/styles.css",
    ]);
    expect(result.edges).toEqual([
      {
        id: "src/index.ts->src/math.ts",
        source: "src/index.ts",
        target: "src/math.ts",
        type: "import",
        specifier: "./math",
      },
      {
        id: "src/index.ts->src/styles.css",
        source: "src/index.ts",
        target: "src/styles.css",
        type: "import",
        specifier: "./styles.css",
      },
    ]);

    const index = result.nodes.find((node) => node.path === "src/index.ts");
    expect(index).toMatchObject({
      name: "index.ts",
      language: "typescript",
      extension: "ts",
      dependencyCount: 2,
      dependentCount: 0,
      group: "src",
      groupLabel: "src",
      isEntry: true,
    });

    expect(result.groups).toEqual([
      { id: "src", label: "src", path: "src", nodeCount: 3 },
    ]);
    expect(result.stats).toMatchObject({
      filesInRepository: 5,
      supportedFiles: 4,
      parsedFiles: 2,
      graphNodes: 3,
      graphEdges: 2,
      groups: 1,
      parseErrors: 0,
      skippedLargeFiles: 0,
    });
    expect(result.stats.languages).toEqual({ typescript: 2, css: 1 });
    expect(result.warnings).toEqual([
      expect.objectContaining({ code: "unsupported-files" }),
    ]);
    expect(result.repository).toBe(repository);
    expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("warns when no internal dependencies resolve", async () => {
    const fetched = createFetched({
      "src/a.ts": `import React from "react"; export const A = React;`,
      "src/b.ts": `export const B = 1;`,
    });

    const result = await analyzeFileSet({ repository, fetched });

    expect(result.edges).toEqual([]);
    expect(result.warnings).toEqual([
      expect.objectContaining({ code: "no-dependencies" }),
    ]);
    expect(result.nodes).toHaveLength(2);
  });

  it("prefers explicit import edges when relationships overlap", async () => {
    const fetched = createFetched({
      "src/index.ts": `
        import { b } from "./b";
        const alsoB = require("./b");
      `,
      "src/b.ts": `export const b = 1;`,
    });

    const result = await analyzeFileSet({ repository, fetched });

    expect(result.edges).toHaveLength(1);
    expect(result.edges[0]).toMatchObject({ type: "import", specifier: "./b" });
    expect(result.nodes.find((node) => node.path === "src/b.ts")).toMatchObject({
      dependentCount: 1,
      dependencyCount: 0,
    });
  });

  it("uses the repository-root group for top-level files", async () => {
    const fetched = createFetched({
      "index.ts": `import "./helper";`,
      "helper.ts": `export const helper = true;`,
    });

    const result = await analyzeFileSet({ repository, fetched });

    expect(result.nodes.every((node) => node.group === "root")).toBe(true);
    expect(result.groups).toEqual([
      { id: "root", label: "Repository root", path: "", nodeCount: 2 },
    ]);
  });

  it("reports analysis progress and completes at the graphing stage", async () => {
    const onProgress = vi.fn();
    const fetched = createFetched({
      "src/index.ts": `import "./helper";`,
      "src/helper.ts": `export const helper = true;`,
    });

    await analyzeFileSet({ repository, fetched }, onProgress);

    const stages = onProgress.mock.calls.map(
      (call) => (call[0] as { stage: string }).stage,
    );
    expect(stages).toContain("parsing");
    expect(stages).toContain("resolving");
    expect(stages).toContain("graphing");
    expect(onProgress).toHaveBeenCalledWith(
      expect.objectContaining({ stage: "parsing", percent: 42 }),
    );
  });
});
