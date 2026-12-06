import type { FileLanguage } from "./types";

export const APP_NAME = "LegacyLens";
export const APP_TAGLINE = "See your codebase differently";

export const LIMITS = {
  maxGraphNodes: 420,
  maxParsedFiles: 2200,
  maxArchiveMb: Number(process.env.LEGACYLENS_MAX_ARCHIVE_MB ?? 60),
  maxArchiveBytes:
    Number(process.env.LEGACYLENS_MAX_ARCHIVE_MB ?? 60) * 1024 * 1024,
  maxUncompressedBytes: 180 * 1024 * 1024,
  maxFileBytes: 512 * 1024,
  maxFilesInArchive: 60_000,
  maxSourcePreviewBytes: 120 * 1024,
} as const;

export const LANGUAGE_ORDER: FileLanguage[] = [
  "typescript",
  "tsx",
  "javascript",
  "jsx",
  "json",
  "css",
  "scss",
  "other",
];

export const LANGUAGE_META: Record<
  FileLanguage,
  { label: string; shortLabel: string; color: string; textColor: string }
> = {
  typescript: {
    label: "TypeScript",
    shortLabel: "TS",
    color: "#4f9cff",
    textColor: "#cfe4ff",
  },
  tsx: {
    label: "TSX",
    shortLabel: "TSX",
    color: "#22d3c5",
    textColor: "#c4fff8",
  },
  javascript: {
    label: "JavaScript",
    shortLabel: "JS",
    color: "#f5c542",
    textColor: "#fff2bd",
  },
  jsx: {
    label: "JSX",
    shortLabel: "JSX",
    color: "#f08a65",
    textColor: "#ffe0d3",
  },
  json: {
    label: "JSON",
    shortLabel: "JSON",
    color: "#a78bfa",
    textColor: "#e9e1ff",
  },
  css: {
    label: "CSS",
    shortLabel: "CSS",
    color: "#f472b6",
    textColor: "#ffe1ef",
  },
  scss: {
    label: "SCSS",
    shortLabel: "SCSS",
    color: "#e879f9",
    textColor: "#fbe1ff",
  },
  other: {
    label: "Other",
    shortLabel: "OTHER",
    color: "#94a3b8",
    textColor: "#e2e8f0",
  },
};

const EXTENSION_LANGUAGE: Record<string, FileLanguage> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  json: "json",
  css: "css",
  scss: "scss",
  sass: "scss",
};

export const CODE_EXTENSIONS = new Set([
  "ts",
  "mts",
  "cts",
  "tsx",
  "js",
  "mjs",
  "cjs",
  "jsx",
]);

export const ASSET_EXTENSIONS = new Set(["json", "css", "scss", "sass"]);

export const SUPPORTED_EXTENSIONS = new Set([
  ...CODE_EXTENSIONS,
  ...ASSET_EXTENSIONS,
]);

export const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".output",
  ".turbo",
  ".cache",
  ".parcel-cache",
  ".vercel",
  "dist",
  "build",
  "out",
  "coverage",
  "vendor",
  "__snapshots__",
  "storybook-static",
  "tmp",
  "temp",
]);

export const EXCLUDED_FILE_PATTERNS = [
  /\.min\.(js|css)$/i,
  /\.bundle\.(js|css)$/i,
  /\.map$/i,
  /\.generated\./i,
  /\.d\.ts$/i,
  /(^|\/)package-lock\.json$/i,
  /(^|\/)pnpm-lock\.yaml$/i,
  /(^|\/)yarn\.lock$/i,
];

export const ENTRY_FILE_NAMES = new Set([
  "index",
  "main",
  "app",
  "server",
  "client",
  "page",
  "layout",
  "route",
]);

export function extensionOf(path: string): string {
  const name = path.split("/").pop() ?? path;
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function languageForPath(path: string): FileLanguage {
  return EXTENSION_LANGUAGE[extensionOf(path)] ?? "other";
}

export function isCodePath(path: string): boolean {
  return CODE_EXTENSIONS.has(extensionOf(path));
}

export function isAssetPath(path: string): boolean {
  return ASSET_EXTENSIONS.has(extensionOf(path));
}

export function isSupportedPath(path: string): boolean {
  return SUPPORTED_EXTENSIONS.has(extensionOf(path));
}
