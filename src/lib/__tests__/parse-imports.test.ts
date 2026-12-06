import { describe, expect, it } from "vitest";

import { parseFileImports } from "../analyzer/parse-imports";
import type { ResolverContext } from "../analyzer/resolve-import";

const files = new Map<string, string>([
  ["src/index.ts", ""],
  ["src/helpers/math.ts", ""],
  ["src/helpers/types.ts", ""],
  ["src/components/Card.tsx", ""],
  ["src/styles/app.css", ""],
]);

const context: ResolverContext = { files, aliases: { baseUrl: "", paths: {} } };

describe("parseFileImports", () => {
  it("extracts static, re-export, require, and dynamic imports", () => {
    const source = `
      import { add } from "./helpers/math";
      import type { Shape } from "./helpers/types";
      export { Card } from "./components/Card";
      const styles = require("./styles/app.css");
      const lazy = import("./helpers/math");
    `;

    const result = parseFileImports("src/index.ts", source, context);

    expect(result.parseError).toBeNull();
    expect(result.externalCount).toBe(0);
    expect(result.dependencies).toEqual([
      {
        source: "src/index.ts",
        target: "src/helpers/math.ts",
        type: "import",
        specifier: "./helpers/math",
      },
      {
        source: "src/index.ts",
        target: "src/helpers/types.ts",
        type: "import",
        specifier: "./helpers/types",
      },
      {
        source: "src/index.ts",
        target: "src/components/Card.tsx",
        type: "export",
        specifier: "./components/Card",
      },
      {
        source: "src/index.ts",
        target: "src/styles/app.css",
        type: "require",
        specifier: "./styles/app.css",
      },
      {
        source: "src/index.ts",
        target: "src/helpers/math.ts",
        type: "dynamic",
        specifier: "./helpers/math",
      },
    ]);
  });

  it("deduplicates identical relationships but keeps distinct edge types", () => {
    const source = `
      import { a } from "./helpers/math";
      import { b } from "./helpers/math";
      const c = require("./helpers/math");
    `;

    const result = parseFileImports("src/index.ts", source, context);

    expect(result.dependencies).toHaveLength(2);
    expect(result.dependencies.map((dependency) => dependency.type)).toEqual([
      "import",
      "require",
    ]);
  });

  it("counts unresolved packages without creating graph edges", () => {
    const source = `
      import fs from "node:fs";
      import path from "path";
      import React from "react";
      import { add } from "./helpers/math";
    `;

    const result = parseFileImports("src/index.ts", source, context);

    expect(result.externalCount).toBe(3);
    expect(result.dependencies).toHaveLength(1);
    expect(result.dependencies[0]?.target).toBe("src/helpers/math.ts");
  });

  it("ignores self imports and non-literal specifiers", () => {
    const source = `
      import "./index";
      const name = "./helpers/math";
      import(name);
      export * from "./helpers/math";
    `;

    const result = parseFileImports("src/index.ts", source, context);

    expect(result.dependencies).toEqual([
      {
        source: "src/index.ts",
        target: "src/helpers/math.ts",
        type: "export",
        specifier: "./helpers/math",
      },
    ]);
  });

  it("supports TypeScript import-equals declarations", () => {
    const result = parseFileImports(
      "src/index.ts",
      `import math = require("./helpers/math");`,
      context,
    );

    expect(result.dependencies).toHaveLength(1);
    expect(result.dependencies[0]).toMatchObject({
      target: "src/helpers/math.ts",
      type: "require",
    });
  });

  it("does not throw on malformed source", () => {
    const result = parseFileImports(
      "src/index.ts",
      `import { from "./helpers/math"; const = ;`,
      context,
    );

    expect(result.parseError).toBeNull();
    expect(Array.isArray(result.dependencies)).toBe(true);
  });
});
