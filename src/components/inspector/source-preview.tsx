"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Highlight, type PrismTheme } from "prism-react-renderer";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";

import { formatBytes } from "@/lib/utils";
import type { RepositoryInfo, SourceResponse } from "@/lib/types";

const sourceCache = new Map<string, SourceResponse>();
const MAX_RENDERED_LINES = 1400;

const theme: PrismTheme = {
  plain: {
    color: "#b8c8d8",
    backgroundColor: "transparent",
  },
  styles: [
    {
      types: ["comment", "prolog", "doctype", "cdata"],
      style: { color: "#53687b", fontStyle: "italic" },
    },
    {
      types: ["punctuation"],
      style: { color: "#7f95a8" },
    },
    {
      types: ["namespace"],
      style: { opacity: 0.8 },
    },
    {
      types: ["property", "tag", "constant", "symbol", "deleted"],
      style: { color: "#f08a8a" },
    },
    {
      types: ["boolean", "number"],
      style: { color: "#e7b779" },
    },
    {
      types: ["selector", "attr-name", "string", "char", "builtin", "inserted"],
      style: { color: "#a5dfb2" },
    },
    {
      types: ["operator", "entity", "url", "variable"],
      style: { color: "#8fb8d8" },
    },
    {
      types: ["atrule", "attr-value", "keyword"],
      style: { color: "#78d8d0" },
    },
    {
      types: ["function", "class-name"],
      style: { color: "#8cc8ff" },
    },
    {
      types: ["regex", "important"],
      style: { color: "#f4c66f" },
    },
    {
      types: ["important", "bold"],
      style: { fontWeight: "bold" },
    },
    {
      types: ["italic"],
      style: { fontStyle: "italic" },
    },
  ],
};

function prismLanguage(language: string): string {
  if (language === "tsx") return "tsx";
  if (language === "typescript") return "typescript";
  if (language === "jsx") return "jsx";
  if (language === "javascript") return "javascript";
  if (language === "json") return "json";
  if (language === "css") return "css";
  if (language === "scss") return "scss";
  return "tsx";
}

function friendlyError(data: unknown, status: number): string {
  if (
    data &&
    typeof data === "object" &&
    "error" in data &&
    data.error &&
    typeof data.error === "object" &&
    "message" in data.error &&
    typeof (data.error as { message: unknown }).message === "string"
  ) {
    return (data.error as { message: string }).message;
  }
  return `Source preview request failed (${status}).`;
}

export function SourcePreview({
  analysisId,
  repository,
  path,
  language,
}: {
  analysisId: string;
  repository: RepositoryInfo;
  path: string;
  language: string;
}) {
  const cacheKey = `${analysisId}:${repository.fullName}@${repository.defaultBranch}/${path}`;
  const [source, setSource] = useState<SourceResponse | null>(
    sourceCache.get(cacheKey) ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!sourceCache.has(cacheKey));
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          owner: repository.owner,
          repo: repository.name,
          ref: repository.defaultBranch,
          path,
        });
        const response = await fetch(`/api/source?${params.toString()}`, {
          signal,
        });
        if (response.status === 401) {
          window.location.assign("/login?error=session_expired&next=%2F");
          return;
        }
        const data: unknown = await response.json();
        if (!response.ok) {
          throw new Error(friendlyError(data, response.status));
        }
        const next = data as SourceResponse;
        sourceCache.set(cacheKey, next);
        setSource(next);
      } catch (requestError) {
        if (
          requestError instanceof DOMException &&
          requestError.name === "AbortError"
        ) {
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "The source preview could not be loaded.",
        );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [cacheKey, path, repository],
  );

  useEffect(() => {
    const cached = sourceCache.get(cacheKey);
    if (cached && reloadToken === 0) {
      setSource(cached);
      setError(null);
      setLoading(false);
      return;
    }
    setSource(null);
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [cacheKey, load, reloadToken]);

  const rendered = useMemo(() => {
    if (!source) return null;
    const lines = source.text.split("\n");
    return {
      text: lines.slice(0, MAX_RENDERED_LINES).join("\n"),
      shown: Math.min(lines.length, MAX_RENDERED_LINES),
      total: lines.length,
    };
  }, [source]);

  if (loading) {
    return (
      <div className="source-status">
        <Loader2 size={13} className="animate-spin text-[#5eead4]" />
        Reading source from GitHub
      </div>
    );
  }

  if (error) {
    return (
      <div className="source-status is-error">
        <div className="flex flex-col items-center gap-2">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={12} />
            {error}
          </span>
          <button
            type="button"
            className="button-secondary"
            onClick={() => setReloadToken((value) => value + 1)}
          >
            <RotateCcw size={10} />
            Retry preview
          </button>
        </div>
      </div>
    );
  }

  if (!source || !rendered) return null;

  const shortenedByLines = rendered.total > rendered.shown;

  return (
    <div>
      <div className="source-toolbar">
        <span>read-only</span>
        <span>·</span>
        <span>{formatBytes(source.bytes)}</span>
        <span className="source-lines">
          {source.lineCount.toLocaleString()} lines
        </span>
      </div>

      <Highlight
        theme={theme}
        code={rendered.text}
        language={prismLanguage(language)}
      >
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre className="code-scroll">
            {tokens.map((line, lineIndex) => (
              <div
                {...getLineProps({ line })}
                key={lineIndex}
                className="code-line"
              >
                <span className="code-line-number" key="line-number">
                  {lineIndex + 1}
                </span>
                <span className="code-line-content" key="line-content">
                  {line.map((token, tokenIndex) => (
                    <span
                      {...getTokenProps({ token })}
                      key={tokenIndex}
                    />
                  ))}
                </span>
              </div>
            ))}
          </pre>
        )}
      </Highlight>

      {source.truncated || shortenedByLines ? (
        <div className="source-notice">
          <AlertTriangle size={10} />
          Preview limited to{" "}
          {shortenedByLines
            ? `${rendered.shown.toLocaleString()} of ${rendered.total.toLocaleString()} lines`
            : "120 KB"}
          . The file was not modified.
        </div>
      ) : null}
    </div>
  );
}
