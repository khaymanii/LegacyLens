import { randomUUID } from "node:crypto";
import path from "node:path";

import {
  ENTRY_FILE_NAMES,
  LIMITS,
  isAssetPath,
  isCodePath,
  languageForPath,
} from "../constants";
import { LegacyLensError } from "../errors";
import {
  downloadAndExtractRepository,
  fetchRepositoryInfo,
  type FetchedRepository,
} from "../github/fetch-repository";
import type { ParsedRepositoryUrl } from "../github/parse-repository-url";
import type {
  AnalysisProgress,
  AnalysisResult,
  AnalysisWarning,
  EdgeType,
  FileLanguage,
  GraphEdge,
  GraphGroup,
  GraphNode,
  RepositoryInfo,
} from "../types";
import { parseFileImports, type RawDependency } from "./parse-imports";
import { loadPathAliases, type ResolverContext } from "./resolve-import";

type ProgressReporter = (progress: AnalysisProgress) => void;

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

function groupForPath(filePath: string): string {
  const directories = filePath.split("/").slice(0, -1);
  if (directories.length === 0) return "root";

  const top = directories[0];
  if (["packages", "apps", "libs"].includes(top) && directories.length > 1) {
    return directories.slice(0, 2).join("/");
  }

  if (top === "src" && directories.length > 1) {
    return directories.slice(0, 2).join("/");
  }

  // Top-level folders such as test/, examples/, and docs/ are clearer as one
  // module than as dozens of tiny sub-clusters.
  return top;
}

function groupLabel(group: string): string {
  return group === "root" ? "Repository root" : group;
}

function isTestLike(filePath: string): boolean {
  return /(^|\/)(__tests__|tests?|specs?|__mocks__|stories)(\/|$)|\.(test|spec|stories)\.[^.]+$/i.test(
    filePath,
  );
}

function parsePriority(filePath: string): number {
  let score = 0;
  const lower = filePath.toLowerCase();
  const depth = lower.split("/").length;

  if (/^(src|app|lib|packages|apps)\//.test(lower)) score += 18;
  if (depth <= 3) score += 8;
  if (depth <= 5) score += 4;
  if (isTestLike(filePath)) score -= 16;
  if (/(^|\/)(examples?|benchmarks?|docs?|scripts)\//.test(lower)) score -= 7;
  if (ENTRY_FILE_NAMES.has(path.posix.basename(filePath, path.posix.extname(filePath)))) {
    score += 14;
  }
  score -= depth;

  return score;
}

function packageEntryPoints(files: Map<string, string>): Set<string> {
  const entries = new Set<string>();
  for (const [filePath, contents] of files) {
    if (!filePath.endsWith("package.json")) continue;
    // Avoid trying to parse huge lockfile-like JSON files.
    if (contents.length > 100_000) continue;
    try {
      const parsed = JSON.parse(contents) as Record<string, unknown>;
      const base = path.posix.dirname(filePath);
      for (const field of ["main", "module", "source", "browser"]) {
        const value = parsed[field];
        if (typeof value !== "string" || value.includes("://")) continue;
        const target = path.posix
          .normalize(path.posix.join(base, value))
          .replace(/^\.\//, "");
        entries.add(target);
        entries.add(target.replace(/\.(js|mjs|cjs)$/i, ""));
      }
    } catch {
      // package.json is optional metadata; ignore malformed files.
    }
  }
  return entries;
}

function isEntryFile(
  filePath: string,
  packageEntries: Set<string>,
): boolean {
  if (packageEntries.has(filePath)) return true;
  const stem = path.posix.basename(filePath, path.posix.extname(filePath));
  if (!ENTRY_FILE_NAMES.has(stem)) return false;
  const depth = filePath.split("/").length;
  if (depth <= 4) return true;
  return /(^|\/)(src|app|pages|server|client)\//.test(filePath);
}

function selectGraphNodes(
  candidates: string[],
  dependencyMap: Map<string, RawDependency[]>,
  reverseMap: Map<string, RawDependency[]>,
  files: Map<string, string>,
  packageEntries: Set<string>,
): string[] {
  if (candidates.length <= LIMITS.maxGraphNodes) {
    return candidates;
  }

  const scored = candidates.map((filePath) => {
    const incoming = reverseMap.get(filePath)?.length ?? 0;
    const outgoing = dependencyMap.get(filePath)?.length ?? 0;
    const entry = isEntryFile(filePath, packageEntries) ? 40 : 0;
    const asset = isAssetPath(filePath) ? -12 : 0;
    const size = files.get(filePath)?.length ?? 0;
    return {
      path: filePath,
      score:
        incoming * 7 +
        outgoing * 3 +
        entry +
        asset +
        parsePriority(filePath) +
        Math.min(size / 40_000, 3),
    };
  });

  scored.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));

  const selected = new Set<string>();
  const groups = new Map<string, string[]>();
  for (const item of scored) {
    const group = groupForPath(item.path);
    const groupItems = groups.get(group) ?? [];
    groupItems.push(item.path);
    groups.set(group, groupItems);
  }

  // Keep every module visible rather than letting one dense folder consume the
  // entire node budget.
  for (const groupItems of groups.values()) {
    if (selected.size >= LIMITS.maxGraphNodes) break;
    const first = groupItems[0];
    if (first) selected.add(first);
  }

  for (const item of scored) {
    if (selected.size >= LIMITS.maxGraphNodes) break;
    selected.add(item.path);
  }

  return candidates.filter((filePath) => selected.has(filePath));
}

export interface AnalysisInput {
  repository: RepositoryInfo;
  fetched: FetchedRepository;
}

export async function analyzeFileSet(
  { repository, fetched }: AnalysisInput,
  onProgress?: ProgressReporter,
): Promise<AnalysisResult> {
  const { files } = fetched;
  const warnings: AnalysisWarning[] = [];
  const aliases = loadPathAliases(files);
  const context: ResolverContext = { files, aliases };
  const packageEntries = packageEntryPoints(files);

  const codePaths = [...files.keys()]
    .filter((filePath) => isCodePath(filePath))
    .sort((a, b) => parsePriority(b) - parsePriority(a) || a.localeCompare(b));

  const parsedPaths = codePaths.slice(0, LIMITS.maxParsedFiles);
  if (parsedPaths.length < codePaths.length) {
    warnings.push({
      code: "truncated-parse",
      message: `Analyzed the ${parsedPaths.length.toLocaleString()} highest-priority source files. ${(codePaths.length - parsedPaths.length).toLocaleString()} additional files were not parsed.`,
    });
  }

  const dependencyMap = new Map<string, RawDependency[]>();
  const reverseMap = new Map<string, RawDependency[]>();
  const allDependencies: RawDependency[] = [];
  let parseErrors = 0;

  onProgress?.({
    stage: "parsing",
    message: `Parsing ${parsedPaths.length.toLocaleString()} source files`,
    percent: 42,
  });

  for (let index = 0; index < parsedPaths.length; index += 1) {
    const filePath = parsedPaths[index];
    const source = files.get(filePath);
    if (source === undefined) continue;

    const parsed = parseFileImports(filePath, source, context);
    if (parsed.parseError) parseErrors += 1;

    dependencyMap.set(filePath, parsed.dependencies);
    allDependencies.push(...parsed.dependencies);
    for (const dependency of parsed.dependencies) {
      const list = reverseMap.get(dependency.target) ?? [];
      list.push(dependency);
      reverseMap.set(dependency.target, list);
    }

    if (index % 120 === 0) {
      const fraction = parsedPaths.length ? index / parsedPaths.length : 1;
      onProgress?.({
        stage: "parsing",
        message: `Parsing ${index.toLocaleString()} / ${parsedPaths.length.toLocaleString()} files`,
        percent: 42 + Math.round(fraction * 34),
      });
      if (index % 360 === 0) await yieldToEventLoop();
    }
  }

  onProgress?.({
    stage: "resolving",
    message: "Connecting internal dependencies",
    percent: 80,
  });
  await yieldToEventLoop();

  const candidateSet = new Set<string>();
  for (const filePath of parsedPaths) candidateSet.add(filePath);
  for (const dependency of allDependencies) {
    if (files.has(dependency.target)) candidateSet.add(dependency.target);
  }
  const candidates = [...candidateSet];
  const selectedPaths = selectGraphNodes(
    candidates,
    dependencyMap,
    reverseMap,
    files,
    packageEntries,
  );
  const selected = new Set(selectedPaths);

  if (selectedPaths.length < candidates.length) {
    warnings.push({
      code: "truncated-graph",
      message: `Showing the ${selectedPaths.length} most connected files from ${candidates.length} candidates. Filter or search within the rendered graph.`,
    });
  }

  const edgeMap = new Map<string, GraphEdge>();
  for (const dependency of allDependencies) {
    if (!selected.has(dependency.source) || !selected.has(dependency.target)) {
      continue;
    }
    const key = `${dependency.source}\u0000${dependency.target}`;
    const existing = edgeMap.get(key);
    if (existing) {
      // Prefer the more explicit relationship when a file is both imported and
      // dynamically loaded.
      const priority: Record<EdgeType, number> = {
        import: 4,
        export: 3,
        require: 2,
        dynamic: 1,
      };
      if (priority[dependency.type] > priority[existing.type]) {
        existing.type = dependency.type;
        existing.specifier = dependency.specifier;
      }
      continue;
    }
    edgeMap.set(key, {
      id: `${dependency.source}->${dependency.target}`,
      source: dependency.source,
      target: dependency.target,
      type: dependency.type,
      specifier: dependency.specifier,
    });
  }

  const edges = [...edgeMap.values()].sort((a, b) =>
    a.source.localeCompare(b.source) || a.target.localeCompare(b.target),
  );

  const dependencyCounts = new Map<string, number>();
  const dependentCounts = new Map<string, number>();
  for (const edge of edges) {
    dependencyCounts.set(
      edge.source,
      (dependencyCounts.get(edge.source) ?? 0) + 1,
    );
    dependentCounts.set(
      edge.target,
      (dependentCounts.get(edge.target) ?? 0) + 1,
    );
  }

  const nodes: GraphNode[] = selectedPaths.map((filePath) => {
    const language = languageForPath(filePath);
    const group = groupForPath(filePath);
    const name = path.posix.basename(filePath);
    return {
      id: filePath,
      name,
      path: filePath,
      type: "file",
      language,
      extension: path.posix.extname(filePath).replace(/^\./, ""),
      dependencyCount: dependencyCounts.get(filePath) ?? 0,
      dependentCount: dependentCounts.get(filePath) ?? 0,
      group,
      groupLabel: groupLabel(group),
      size: files.get(filePath)?.length ?? 0,
      isEntry: isEntryFile(filePath, packageEntries),
    };
  });

  nodes.sort((a, b) => a.path.localeCompare(b.path));

  const groupCounts = new Map<string, number>();
  for (const node of nodes) {
    groupCounts.set(node.group, (groupCounts.get(node.group) ?? 0) + 1);
  }
  const groups: GraphGroup[] = [...groupCounts.entries()]
    .map(([id, nodeCount]) => ({
      id,
      label: groupLabel(id),
      path: id === "root" ? "" : id,
      nodeCount,
    }))
    .sort((a, b) => b.nodeCount - a.nodeCount || a.id.localeCompare(b.id));

  const languages: Partial<Record<FileLanguage, number>> = {};
  for (const node of nodes) {
    languages[node.language] = (languages[node.language] ?? 0) + 1;
  }

  if (edges.length === 0) {
    warnings.push({
      code: "no-dependencies",
      message:
        "No internal import relationships were found. LegacyLens only graphs imports that resolve to files inside the repository.",
    });
  }

  if (parseErrors > 0) {
    warnings.push({
      code: "parse-errors",
      message: `${parseErrors.toLocaleString()} files could not be parsed completely. Their resolvable imports may be missing.`,
    });
  }

  if (fetched.skippedLargeFiles > 0) {
    warnings.push({
      code: "large-files",
      message: `${fetched.skippedLargeFiles.toLocaleString()} files larger than ${Math.round(LIMITS.maxFileBytes / 1024)} KB were skipped.`,
    });
  }

  if (fetched.unsupportedFiles > 0) {
    warnings.push({
      code: "unsupported-files",
      message: `${fetched.unsupportedFiles.toLocaleString()} files in other languages (for example Python, Go, Vue, or Svelte) were found but not analyzed. The MVP analyzes JavaScript and TypeScript dependency graphs.`,
    });
  }

  onProgress?.({
    stage: "graphing",
    message: "Building the dependency graph",
    percent: 92,
  });

  return {
    id: randomUUID(),
    repository,
    nodes,
    edges,
    groups,
    stats: {
      filesInRepository: fetched.totalFiles,
      supportedFiles: files.size,
      parsedFiles: parsedPaths.length,
      graphNodes: nodes.length,
      graphEdges: edges.length,
      groups: groups.length,
      languages,
      parseErrors,
      skippedLargeFiles: fetched.skippedLargeFiles,
    },
    limits: {
      maxGraphNodes: LIMITS.maxGraphNodes,
      maxParsedFiles: LIMITS.maxParsedFiles,
      maxArchiveMb: LIMITS.maxArchiveMb,
      maxFileKb: Math.round(LIMITS.maxFileBytes / 1024),
    },
    warnings,
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzePublicRepository(
  parsedRepository: ParsedRepositoryUrl,
  onProgress?: ProgressReporter,
): Promise<AnalysisResult> {
  onProgress?.({
    stage: "validating",
    message: "Validating repository URL",
    percent: 3,
  });

  onProgress?.({
    stage: "metadata",
    message: "Reading repository metadata from GitHub",
    percent: 8,
  });

  const repository = await fetchRepositoryInfo(parsedRepository);

  onProgress?.({
    stage: "downloading",
    message: `Downloading ${repository.fullName} from GitHub`,
    percent: 16,
  });

  const fetched = await downloadAndExtractRepository(repository, (fraction) => {
    onProgress?.({
      stage: "extracting",
      message: "Extracting supported source files",
      percent: 26 + Math.round(fraction * 13),
    });
  });

  if (fetched.files.size === 0) {
    throw new LegacyLensError(
      "no_supported_files",
      "No analyzable source files were found in this repository.",
      422,
    );
  }

  onProgress?.({
    stage: "parsing",
    message: `Found ${fetched.files.size.toLocaleString()} supported files`,
    percent: 40,
  });

  const result = await analyzeFileSet(
    { repository, fetched },
    onProgress,
  );

  onProgress?.({
    stage: "complete",
    message: "Graph ready",
    percent: 100,
  });

  return result;
}
