import { unzipSync, strFromU8 } from "fflate";

import {
  EXCLUDED_DIRS,
  EXCLUDED_FILE_PATTERNS,
  LIMITS,
  isSupportedPath,
} from "../constants";
import { LegacyLensError } from "../errors";
import type { RepositoryInfo } from "../types";
import type { ParsedRepositoryUrl } from "./parse-repository-url";

interface GitHubRepositoryResponse {
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  default_branch: string;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  license: { spdx_id?: string | null; name?: string | null } | null;
  owner: { login: string; avatar_url?: string | null };
  updated_at?: string;
}

export interface FetchedRepository {
  files: Map<string, string>;
  archiveBytes: number;
  skippedLargeFiles: number;
  unsupportedFiles: number;
  totalFiles: number;
}

const UNSUPPORTED_SOURCE_EXTENSIONS = new Set([
  "py",
  "pyi",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "rb",
  "php",
  "cs",
  "cpp",
  "cc",
  "c",
  "h",
  "hpp",
  "swift",
  "m",
  "mm",
  "scala",
  "clj",
  "ex",
  "exs",
  "erl",
  "lua",
  "r",
  "jl",
  "dart",
  "vue",
  "svelte",
  "astro",
  "html",
  "htm",
  "sh",
  "bash",
  "ps1",
  "sql",
]);

const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "bmp",
  "avif",
  "svg",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "mp3",
  "mp4",
  "mov",
  "webm",
  "wav",
  "pdf",
  "zip",
  "gz",
  "tgz",
  "jar",
  "wasm",
  "exe",
  "dll",
  "so",
  "dylib",
  "db",
  "sqlite",
]);

function githubHeaders(accept: string): HeadersInit {
  const token = process.env.GITHUB_TOKEN?.trim();
  return {
    Accept: accept,
    "User-Agent": "LegacyLens/0.1 (+https://github.com/legacylens)",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function timedFetch(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
}

function githubApiError(response: Response, notFoundMessage: string): never {
  const remaining = response.headers.get("x-ratelimit-remaining");
  if (response.status === 404) {
    throw new LegacyLensError("repository_not_found", notFoundMessage, 404);
  }
  if (
    response.status === 429 ||
    (response.status === 403 && remaining === "0")
  ) {
    throw new LegacyLensError(
      "github_rate_limit",
      "GitHub's public API rate limit was reached. Add a GITHUB_TOKEN to .env.local, or try again later.",
      429,
    );
  }
  if (response.status === 401) {
    throw new LegacyLensError(
      "github_auth",
      "GitHub rejected the configured GITHUB_TOKEN. Check the token in .env.local.",
      401,
    );
  }
  if (response.status === 451) {
    throw new LegacyLensError(
      "repository_unavailable",
      "GitHub reports that this repository is unavailable in this region.",
      451,
    );
  }
  throw new LegacyLensError(
    "github_error",
    `GitHub returned an unexpected response (${response.status}). Try again shortly.`,
    502,
  );
}

export async function fetchRepositoryInfo(
  parsed: ParsedRepositoryUrl,
): Promise<RepositoryInfo> {
  const response = await timedFetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
    { headers: githubHeaders("application/vnd.github+json") },
    20_000,
  );

  if (!response.ok) {
    githubApiError(
      response,
      "Repository not found. Check the URL and make sure the repository is public.",
    );
  }

  const data = (await response.json()) as GitHubRepositoryResponse;
  const branch = parsed.ref || data.default_branch || "main";

  return {
    owner: data.owner.login,
    name: data.name,
    fullName: data.full_name,
    url: data.html_url,
    description: data.description,
    defaultBranch: branch,
    stars: data.stargazers_count ?? 0,
    forks: data.forks_count ?? 0,
    primaryLanguage: data.language,
    license: data.license?.spdx_id ?? data.license?.name ?? null,
    avatarUrl: data.owner.avatar_url ?? null,
    updatedAt: data.updated_at ?? null,
  };
}

function relativeArchivePath(rawPath: string): string | null {
  const normalized = rawPath.replaceAll("\\", "/").replace(/^\/+/, "");
  const parts = normalized.split("/").filter(Boolean);
  // GitHub archives wrap every entry in a single <repo>-<ref> directory.
  if (parts.length < 2) return null;
  return parts.slice(1).join("/");
}

function shouldExtract(relativePath: string, size: number): boolean {
  const parts = relativePath.split("/");
  if (parts.some((part) => EXCLUDED_DIRS.has(part.toLowerCase()))) {
    return false;
  }

  if (EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(relativePath))) {
    return false;
  }

  const extension = relativePath.split(".").pop()?.toLowerCase() ?? "";
  if (BINARY_EXTENSIONS.has(extension)) return false;
  if (!isSupportedPath(relativePath)) return false;
  if (size > LIMITS.maxFileBytes) return false;
  if (relativePath.length > 500) return false;

  return true;
}

function decodeText(bytes: Uint8Array): string | null {
  if (bytes.length > 0 && bytes.subarray(0, 4000).includes(0)) return null;
  const text = strFromU8(bytes);
  return text.includes("\uFFFD") ? null : text;
}

export async function downloadAndExtractRepository(
  info: RepositoryInfo,
  onExtractProgress?: (fraction: number) => void,
): Promise<{
  files: Map<string, string>;
  archiveBytes: number;
  skippedLargeFiles: number;
  unsupportedFiles: number;
  totalFiles: number;
}> {
  const branchPath = info.defaultBranch
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const archiveUrl = `https://codeload.github.com/${encodeURIComponent(info.owner)}/${encodeURIComponent(info.name)}/zip/refs/heads/${branchPath}`;

  const response = await timedFetch(
    archiveUrl,
    { headers: githubHeaders("application/zip") },
    60_000,
  );

  if (!response.ok) {
    if (response.status === 404) {
      throw new LegacyLensError(
        "branch_not_found",
        `GitHub could not download the "${info.defaultBranch}" branch. The repository may be empty or the branch may no longer exist.`,
        404,
      );
    }
    if (response.status === 429) {
      throw new LegacyLensError(
        "github_rate_limit",
        "GitHub is limiting downloads right now. Wait a moment and try again.",
        429,
      );
    }
    throw new LegacyLensError(
      "download_failed",
      `GitHub returned an unexpected response while downloading the repository (${response.status}).`,
      502,
    );
  }

  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > LIMITS.maxArchiveBytes) {
    throw new LegacyLensError(
      "repository_too_large",
      `This repository archive is ${(declaredLength / 1024 / 1024).toFixed(1)} MB. LegacyLens currently supports archives up to ${LIMITS.maxArchiveMb} MB.`,
      413,
    );
  }

  const buffer = await response.arrayBuffer();
  const archiveBytes = buffer.byteLength;
  if (archiveBytes > LIMITS.maxArchiveBytes) {
    throw new LegacyLensError(
      "repository_too_large",
      `This repository archive is ${(archiveBytes / 1024 / 1024).toFixed(1)} MB. LegacyLens currently supports archives up to ${LIMITS.maxArchiveMb} MB.`,
      413,
    );
  }

  const zip = new Uint8Array(buffer);
  let acceptedEntries = 0;
  let acceptedBytes = 0;
  let totalEntries = 0;
  let skippedLargeFiles = 0;
  let unsupportedFiles = 0;

  // The first pass reads the central directory without inflating any files,
  // which lets us reject zip bombs and enormous repositories before allocating.
  try {
    unzipSync(zip, {
      filter: (entry) => {
        totalEntries += 1;
        if (totalEntries > LIMITS.maxFilesInArchive) {
          throw new LegacyLensError(
            "repository_too_large",
            "This repository contains too many files for the MVP to inspect. Try a smaller repository.",
            413,
          );
        }
        const relative = relativeArchivePath(entry.name);
        if (!relative) return false;
        if (!shouldExtract(relative, entry.originalSize)) {
          const extension = relative.split(".").pop()?.toLowerCase() ?? "";
          if (
            isSupportedPath(relative) &&
            entry.originalSize > LIMITS.maxFileBytes &&
            !EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(relative))
          ) {
            skippedLargeFiles += 1;
          } else if (UNSUPPORTED_SOURCE_EXTENSIONS.has(extension)) {
            unsupportedFiles += 1;
          }
          return false;
        }
        acceptedEntries += 1;
        acceptedBytes += entry.originalSize;
        if (acceptedBytes > LIMITS.maxUncompressedBytes) {
          throw new LegacyLensError(
            "repository_too_large",
            "The extracted source is too large for the MVP to analyze. Try a smaller repository.",
            413,
          );
        }
        return false;
      },
    });
  } catch (error) {
    if (error instanceof LegacyLensError) throw error;
    throw new LegacyLensError(
      "invalid_archive",
      "GitHub returned an archive LegacyLens could not read. The repository may be empty.",
      422,
    );
  }

  if (acceptedEntries === 0) {
    throw new LegacyLensError(
      "no_supported_files",
      "No JavaScript, TypeScript, JSX, TSX, CSS, or JSON files were found. The repository may use an unsupported language.",
      422,
    );
  }

  const extracted = unzipSync(zip, {
    filter: (entry) => {
      const relative = relativeArchivePath(entry.name);
      return Boolean(relative && shouldExtract(relative, entry.originalSize));
    },
  });

  const files = new Map<string, string>();
  let decoded = 0;
  for (const [archivePath, bytes] of Object.entries(extracted)) {
    const relative = relativeArchivePath(archivePath);
    if (!relative) continue;
    const text = decodeText(bytes);
    if (text === null) continue;
    // Keep the actual newline style for the source viewer.
    files.set(relative, text);
    decoded += 1;
    if (decoded % 120 === 0) {
      onExtractProgress?.(decoded / Math.max(acceptedEntries, 1));
    }
  }

  onExtractProgress?.(1);

  return {
    files,
    archiveBytes,
    skippedLargeFiles,
    unsupportedFiles,
    totalFiles: totalEntries,
  };
}
