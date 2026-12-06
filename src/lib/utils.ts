import type { AnalysisResult, GraphEdge, GraphNode } from "./types";

export function cn(
  ...values: Array<string | false | null | undefined>
): string {
  return values.filter(Boolean).join(" ");
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}m`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  }
  return String(value);
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Unknown";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function getDirectoryLabel(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index === -1 ? "." : filePath.slice(0, index);
}

export function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}

export function buildAdjacency(nodes: GraphNode[], edges: GraphEdge[]) {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const dependencies = new Map<string, string[]>();
  const dependents = new Map<string, string[]>();

  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    const sourceList = dependencies.get(edge.source) ?? [];
    sourceList.push(edge.target);
    dependencies.set(edge.source, sourceList);

    const targetList = dependents.get(edge.target) ?? [];
    targetList.push(edge.source);
    dependents.set(edge.target, targetList);
  }

  for (const list of dependencies.values()) list.sort();
  for (const list of dependents.values()) list.sort();

  return { nodeMap, dependencies, dependents };
}

export function getNeighborhood(
  selectedId: string | null,
  edges: GraphEdge[],
): Set<string> {
  const set = new Set<string>();
  if (!selectedId) return set;
  set.add(selectedId);
  for (const edge of edges) {
    if (edge.source === selectedId) set.add(edge.target);
    if (edge.target === selectedId) set.add(edge.source);
  }
  return set;
}

export function prepareGraphSelection(
  result: AnalysisResult,
  selectedId: string | null,
): {
  nodeMap: Map<string, GraphNode>;
  dependencies: Map<string, string[]>;
  dependents: Map<string, string[]>;
  neighborhood: Set<string>;
} {
  const adjacency = buildAdjacency(result.nodes, result.edges);
  return {
    ...adjacency,
    neighborhood: getNeighborhood(selectedId, result.edges),
  };
}

export function highlightMatch(text: string, query: string): Array<{
  value: string;
  match: boolean;
}> {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return [{ value: text, match: false }];
  const lower = text.toLowerCase();
  const index = lower.indexOf(normalizedQuery);
  if (index === -1) return [{ value: text, match: false }];
  return [
    { value: text.slice(0, index), match: false },
    {
      value: text.slice(index, index + normalizedQuery.length),
      match: true,
    },
    { value: text.slice(index + normalizedQuery.length), match: false },
  ].filter((part) => part.value.length > 0);
}

export function getLanguageRowLabel(language: string, count: number): string {
  return `${language} (${count})`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function hashCode(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function deterministicUnit(input: string): number {
  return hashCode(input) / 4294967295;
}
