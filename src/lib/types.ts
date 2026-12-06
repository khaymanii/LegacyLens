export type FileLanguage =
  | "typescript"
  | "tsx"
  | "javascript"
  | "jsx"
  | "json"
  | "css"
  | "scss"
  | "other";

export type GraphNodeType = "file" | "module";

export type EdgeType = "import" | "export" | "dynamic" | "require";

export interface RepositoryInfo {
  owner: string;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  defaultBranch: string;
  stars: number;
  forks: number;
  primaryLanguage: string | null;
  license: string | null;
  avatarUrl: string | null;
  updatedAt: string | null;
}

export interface GraphNode {
  id: string;
  name: string;
  path: string;
  type: GraphNodeType;
  language: FileLanguage;
  extension: string;
  dependencyCount: number;
  dependentCount: number;
  group: string;
  groupLabel: string;
  size: number;
  isEntry: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: EdgeType;
  specifier: string;
}

export interface GraphGroup {
  id: string;
  label: string;
  path: string;
  nodeCount: number;
}

export interface AnalysisStats {
  filesInRepository: number;
  supportedFiles: number;
  parsedFiles: number;
  graphNodes: number;
  graphEdges: number;
  groups: number;
  languages: Partial<Record<FileLanguage, number>>;
  parseErrors: number;
  skippedLargeFiles: number;
}

export interface AnalysisLimits {
  maxGraphNodes: number;
  maxParsedFiles: number;
  maxArchiveMb: number;
  maxFileKb: number;
}

export interface AnalysisWarning {
  code:
    | "truncated-graph"
    | "truncated-parse"
    | "parse-errors"
    | "large-files"
    | "unsupported-files"
    | "no-dependencies"
    | "branch-fallback";
  message: string;
}

export interface AnalysisResult {
  id: string;
  repository: RepositoryInfo;
  nodes: GraphNode[];
  edges: GraphEdge[];
  groups: GraphGroup[];
  stats: AnalysisStats;
  limits: AnalysisLimits;
  warnings: AnalysisWarning[];
  analyzedAt: string;
}

export interface AnalysisProgress {
  stage:
    | "validating"
    | "metadata"
    | "downloading"
    | "extracting"
    | "parsing"
    | "resolving"
    | "graphing"
    | "complete";
  message: string;
  percent: number;
}

export type AnalyzeStreamEvent =
  | { type: "progress"; progress: AnalysisProgress }
  | { type: "result"; result: AnalysisResult }
  | { type: "error"; code: string; message: string };

export interface SourceResponse {
  path: string;
  language: FileLanguage;
  text: string;
  lineCount: number;
  bytes: number;
  truncated: boolean;
}
