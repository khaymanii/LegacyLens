import ts from "typescript";

import type { EdgeType } from "../types";
import { resolveImport, type ResolverContext } from "./resolve-import";

export interface RawDependency {
  source: string;
  target: string;
  type: EdgeType;
  specifier: string;
}

export interface ParsedFileDependencies {
  dependencies: RawDependency[];
  externalCount: number;
  parseError: string | null;
}

function scriptKindFor(path: string): ts.ScriptKind {
  if (path.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (path.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (path.endsWith(".js") || path.endsWith(".mjs") || path.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function literalText(node: ts.Node | undefined): string | null {
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}

function importTypeForCall(node: ts.CallExpression): EdgeType | null {
  if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return "dynamic";
  if (
    ts.isIdentifier(node.expression) &&
    node.expression.text === "require"
  ) {
    return "require";
  }
  return null;
}

export function parseFileImports(
  sourcePath: string,
  source: string,
  context: ResolverContext,
): ParsedFileDependencies {
  const dependencies: RawDependency[] = [];
  const seen = new Set<string>();
  let externalCount = 0;
  let parseError: string | null = null;

  let sourceFile: ts.SourceFile;
  try {
    sourceFile = ts.createSourceFile(
      sourcePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      scriptKindFor(sourcePath),
    );

    const record = (
      specifier: string | null,
      type: EdgeType,
    ): void => {
      if (!specifier) return;
      const target = resolveImport(specifier, sourcePath, context);
      if (!target) {
        externalCount += 1;
        return;
      }
      if (target === sourcePath) return;
      const key = `${target}:${type}`;
      if (seen.has(key)) return;
      seen.add(key);
      dependencies.push({
        source: sourcePath,
        target,
        type,
        specifier,
      });
    };

    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node)) {
        record(literalText(node.moduleSpecifier), "import");
      } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
        record(literalText(node.moduleSpecifier), "export");
      } else if (ts.isImportEqualsDeclaration(node)) {
        const ref = node.moduleReference;
        if (ts.isExternalModuleReference(ref)) {
          record(literalText(ref.expression), "require");
        }
      } else if (ts.isCallExpression(node)) {
        const type = importTypeForCall(node);
        if (type) {
          record(literalText(node.arguments[0]), type);
        }
      } else if (ts.isImportTypeNode(node)) {
        if (ts.isLiteralTypeNode(node.argument)) {
          record(literalText(node.argument.literal), "dynamic");
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
  } catch (error) {
    parseError =
      error instanceof Error ? error.message : "Unknown TypeScript parser error";
  }

  return { dependencies, externalCount, parseError };
}
