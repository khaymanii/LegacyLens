import path from "node:path";

import ts from "typescript";

import { languageForPath, SUPPORTED_EXTENSIONS } from "../constants";

const RESOLVE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
  ".css",
  ".scss",
  ".sass",
];

const EXTENSION_SUBSTITUTIONS: Record<string, string[]> = {
  ".js": [".ts", ".tsx", ".js", ".jsx"],
  ".jsx": [".tsx", ".jsx", ".ts", ".js"],
  ".mjs": [".mts", ".mjs", ".ts", ".js"],
  ".cjs": [".cts", ".cjs", ".ts", ".js"],
  ".ts": [".ts"],
  ".tsx": [".tsx"],
  ".json": [".json"],
  ".css": [".css"],
  ".scss": [".scss"],
};

export interface PathAliasConfig {
  baseUrl: string;
  paths: Record<string, string[]>;
}

export interface ResolverContext {
  files: Map<string, string>;
  aliases: PathAliasConfig;
}

export function normalizeRepoPath(input: string): string | null {
  const normalized = path.posix.normalize(input.replaceAll("\\", "/"));
  if (
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized === ".." ||
    path.posix.isAbsolute(normalized)
  ) {
    return null;
  }
  return normalized.replace(/^\.\//, "");
}

function cleanSpecifier(specifier: string): string {
  const withoutQuery = specifier.split(/[?#]/, 1)[0] ?? specifier;
  return withoutQuery.trim();
}

function lookup(
  files: Map<string, string>,
  candidate: string,
): string | null {
  const normalized = normalizeRepoPath(candidate);
  if (!normalized) return null;
  if (files.has(normalized)) return normalized;
  return null;
}

function resolveFileCandidate(
  files: Map<string, string>,
  rawCandidate: string,
): string | null {
  const candidate = normalizeRepoPath(rawCandidate);
  if (!candidate) return null;

  const extension = path.posix.extname(candidate).toLowerCase();

  if (extension) {
    const substitutions = EXTENSION_SUBSTITUTIONS[extension] ?? [extension];
    for (const replacement of substitutions) {
      const resolved = lookup(
        files,
        `${candidate.slice(0, -extension.length)}${replacement}`,
      );
      if (resolved) return resolved;
    }
  } else {
    for (const ext of RESOLVE_EXTENSIONS) {
      const resolved = lookup(files, `${candidate}${ext}`);
      if (resolved) return resolved;
    }
  }

  for (const ext of RESOLVE_EXTENSIONS) {
    const resolved = lookup(files, `${candidate}/index${ext}`);
    if (resolved) return resolved;
  }

  return null;
}

function resolveAlias(
  specifier: string,
  aliases: PathAliasConfig,
  files: Map<string, string>,
): string | null {
  const pathEntries = Object.entries(aliases.paths).sort(
    (a, b) => b[0].length - a[0].length,
  );

  for (const [pattern, targets] of pathEntries) {
    const starIndex = pattern.indexOf("*");
    let matchedPart = "";

    if (starIndex === -1) {
      if (specifier !== pattern) continue;
    } else {
      const prefix = pattern.slice(0, starIndex);
      const suffix = pattern.slice(starIndex + 1);
      if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) {
        continue;
      }
      matchedPart = specifier.slice(
        prefix.length,
        specifier.length - suffix.length,
      );
    }

    for (const target of targets) {
      const narrowed = starIndex === -1 ? target : target.replace("*", matchedPart);
      const candidate = path.posix.join(aliases.baseUrl, narrowed);
      const found = resolveFileCandidate(files, candidate);
      if (found) return found;
    }
  }

  if (aliases.baseUrl) {
    return resolveFileCandidate(
      files,
      path.posix.join(aliases.baseUrl, specifier),
    );
  }

  return null;
}

export function resolveImport(
  specifier: string,
  fromPath: string,
  context: ResolverContext,
): string | null {
  const cleaned = cleanSpecifier(specifier);
  if (!cleaned || cleaned.startsWith("node:")) return null;

  if (cleaned.startsWith(".")) {
    const base = path.posix.dirname(fromPath);
    return resolveFileCandidate(
      context.files,
      path.posix.join(base, cleaned),
    );
  }

  const aliasResolved = resolveAlias(
    cleaned,
    context.aliases,
    context.files,
  );
  if (aliasResolved) return aliasResolved;

  // Absolute imports and baseUrl-only configurations are rare but common in
  // older codebases. Try them before treating the import as a package.
  if (cleaned.includes("/") || context.aliases.baseUrl) {
    const rootRelative = resolveFileCandidate(context.files, cleaned);
    if (rootRelative) return rootRelative;
  }

  return null;
}

export function loadPathAliases(files: Map<string, string>): PathAliasConfig {
  const candidates = ["tsconfig.json", "jsconfig.json"];
  for (const configPath of candidates) {
    const contents = files.get(configPath);
    if (!contents) continue;

    try {
      const result = ts.parseConfigFileTextToJson(configPath, contents);
      if (!result.config) continue;
      const compilerOptions = result.config.compilerOptions ?? {};
      const baseUrl =
        typeof compilerOptions.baseUrl === "string"
          ? normalizeRepoPath(compilerOptions.baseUrl) ?? ""
          : "";
      const rawPaths = compilerOptions.paths;
      const paths: Record<string, string[]> = {};

      if (rawPaths && typeof rawPaths === "object") {
        for (const [key, value] of Object.entries(rawPaths)) {
          if (!Array.isArray(value)) continue;
          paths[key] = value.filter(
            (entry): entry is string => typeof entry === "string",
          );
        }
      }

      return { baseUrl, paths };
    } catch {
      // A malformed config should not prevent the rest of the repository from
      // being analyzed. It only means aliases may appear as external imports.
    }
  }

  return { baseUrl: "", paths: {} };
}

export function isAnalyzableSource(path: string): boolean {
  return SUPPORTED_EXTENSIONS.has(path.split(".").pop()?.toLowerCase() ?? "");
}

export function describeLanguage(path: string): string {
  return languageForPath(path);
}
