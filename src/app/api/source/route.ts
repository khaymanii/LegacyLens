import { unauthorizedResponse } from "@/lib/auth/http";
import { getSession } from "@/lib/auth/session";
import { LIMITS, languageForPath, isSupportedPath } from "@/lib/constants";
import { LegacyLensError, toPublicError } from "@/lib/errors";
import type { SourceResponse } from "@/lib/types";

export const runtime = "nodejs";

const OWNER_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const REPO_PATTERN = /^[a-zA-Z0-9._-]{1,100}$/;
const cache = new Map<string, { value: SourceResponse; expires: number }>();
const MAX_CACHE_ENTRIES = 80;
const CACHE_TTL_MS = 5 * 60 * 1000;

function textFromBytes(bytes: Uint8Array): {
  text: string;
  truncated: boolean;
  bytes: number;
} {
  const totalBytes = bytes.byteLength;
  const sliced =
    totalBytes > LIMITS.maxSourcePreviewBytes
      ? bytes.subarray(0, LIMITS.maxSourcePreviewBytes)
      : bytes;
  const text = new TextDecoder("utf-8", { fatal: false })
    .decode(sliced)
    .replace(/^\uFEFF/, "");
  return {
    text,
    truncated: totalBytes > LIMITS.maxSourcePreviewBytes,
    bytes: totalBytes,
  };
}

function validatePath(value: string): string {
  const normalized = value.replaceAll("\\", "/").replace(/^\/+/, "");
  if (
    !normalized ||
    normalized.length > 500 ||
    normalized.split("/").some((part) => part === ".." || part === ".")
  ) {
    throw new LegacyLensError(
      "invalid_path",
      "The requested file path is invalid.",
      400,
    );
  }
  if (!isSupportedPath(normalized)) {
    throw new LegacyLensError(
      "unsupported_file",
      "This file type cannot be displayed in the source viewer.",
      415,
    );
  }
  return normalized;
}

async function fetchFromRaw(
  owner: string,
  repo: string,
  ref: string,
  filePath: string,
): Promise<Response> {
  const encodedRef = ref
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const encodedPath = filePath
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const token = process.env.GITHUB_TOKEN?.trim();
  return fetch(
    `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodedRef}/${encodedPath}`,
    {
      headers: {
        "User-Agent": "LegacyLens/0.1",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    },
  );
}

async function fetchFromContentsApi(
  owner: string,
  repo: string,
  ref: string,
  filePath: string,
): Promise<Response> {
  const encodedPath = filePath
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const token = process.env.GITHUB_TOKEN?.trim();
  return fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    {
      headers: {
        Accept: "application/vnd.github.raw+json",
        "User-Agent": "LegacyLens/0.1",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    },
  );
}

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return unauthorizedResponse();

  try {
    const url = new URL(request.url);
    const owner = url.searchParams.get("owner")?.trim() ?? "";
    const repo = url.searchParams.get("repo")?.trim() ?? "";
    const ref = url.searchParams.get("ref")?.trim() ?? "";
    const rawPath = url.searchParams.get("path")?.trim() ?? "";

    if (!OWNER_PATTERN.test(owner) || !REPO_PATTERN.test(repo)) {
      throw new LegacyLensError(
        "invalid_repository",
        "The repository information is invalid.",
        400,
      );
    }
    if (!ref || ref.length > 255 || ref.includes("\u0000")) {
      throw new LegacyLensError(
        "invalid_ref",
        "The repository branch is invalid.",
        400,
      );
    }

    const filePath = validatePath(rawPath);
    const cacheKey = `${owner}/${repo}@${ref}/${filePath}`;
    const cached = cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return Response.json(cached.value, {
        headers: { "Cache-Control": "private, max-age=60" },
      });
    }

    let response = await fetchFromRaw(owner, repo, ref, filePath);
    if (!response.ok && response.status === 404) {
      response = await fetchFromContentsApi(owner, repo, ref, filePath);
    }

    if (!response.ok) {
      if (response.status === 404) {
        throw new LegacyLensError(
          "source_not_found",
          "This file could not be found in the repository. It may have moved or the branch may have changed.",
          404,
        );
      }
      if (
        response.status === 403 ||
        response.status === 429 ||
        response.headers.get("x-ratelimit-remaining") === "0"
      ) {
        throw new LegacyLensError(
          "github_rate_limit",
          "GitHub is rate limiting source previews. Wait a moment, or configure a GITHUB_TOKEN.",
          429,
        );
      }
      throw new LegacyLensError(
        "source_fetch_failed",
        `GitHub could not return this file (${response.status}).`,
        502,
      );
    }

    const contentLength = Number(response.headers.get("content-length") ?? 0);
    if (contentLength > LIMITS.maxFileBytes) {
      throw new LegacyLensError(
        "source_too_large",
        `This file is larger than the ${Math.round(LIMITS.maxFileBytes / 1024)} KB source preview limit.`,
        413,
      );
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > LIMITS.maxFileBytes) {
      throw new LegacyLensError(
        "source_too_large",
        `This file is larger than the ${Math.round(LIMITS.maxFileBytes / 1024)} KB source preview limit.`,
        413,
      );
    }

    const decoded = textFromBytes(bytes);
    const value: SourceResponse = {
      path: filePath,
      language: languageForPath(filePath),
      text: decoded.text,
      lineCount: decoded.text.split("\n").length,
      bytes: decoded.bytes,
      truncated: decoded.truncated,
    };

    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(cacheKey, { value, expires: Date.now() + CACHE_TTL_MS });

    return Response.json(value, {
      headers: { "Cache-Control": "private, max-age=60" },
    });
  } catch (error) {
    const publicError = toPublicError(error);
    return Response.json(
      { error: { code: publicError.code, message: publicError.message } },
      { status: publicError.status },
    );
  }
}
