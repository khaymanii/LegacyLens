"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { AuthUser } from "@/lib/auth/types";
import type {
  AnalysisProgress,
  AnalysisResult,
  AnalyzeStreamEvent,
  FileLanguage,
  GraphNode,
} from "@/lib/types";
import { LANGUAGE_ORDER } from "@/lib/constants";
import { parseRepositoryUrl } from "@/lib/github/parse-repository-url";
import { AnalysisOverlay } from "./analysis-overlay";
import { EmptyState } from "./empty-state";
import { ErrorCard, type AppError } from "./error-card";
import { GraphWorkspace, type FocusRequest } from "./graph/graph-workspace";
import { FileInspector } from "./inspector/file-inspector";
import { RepoStrip } from "./repo-strip";
import { SearchDialog } from "./search/search-dialog";
import { TopNav } from "./top-nav";

type AppPhase = "idle" | "analyzing" | "ready" | "error";

function getActiveLanguages(result: AnalysisResult): Set<FileLanguage> {
  const present = new Set(
    Object.entries(result.stats.languages)
      .filter(([, count]) => (count ?? 0) > 0)
      .map(([language]) => language as FileLanguage),
  );
  return new Set(
    LANGUAGE_ORDER.filter((language) => present.has(language)),
  );
}

export function LegacyLensApp({ user }: { user: AuthUser }) {
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [phase, setPhase] = useState<AppPhase>("idle");
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeLanguages, setActiveLanguages] = useState<Set<FileLanguage>>(
    () => new Set(LANGUAGE_ORDER),
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [activeRepositoryUrl, setActiveRepositoryUrl] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const focusCounter = useRef(0);

  const selectedNode = result?.nodes.find((node) => node.id === selectedId) ?? null;

  const requestFocus = useCallback((node: GraphNode) => {
    focusCounter.current += 1;
    setFocusRequest({ nodeId: node.id, token: focusCounter.current });
  }, []);

  const resetAnalysis = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase("idle");
    setResult(null);
    setProgress(null);
    setError(null);
    setSelectedId(null);
    setSearchOpen(false);
    setFocusRequest(null);
    setActiveLanguages(new Set(LANGUAGE_ORDER));
  }, []);

  const readStream = useCallback(
    async (
      response: Response,
      onEvent: (event: AnalyzeStreamEvent) => boolean | void,
    ) => {
      if (!response.body) {
        throw new Error("The analysis stream could not be opened.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (line) {
            const event = JSON.parse(line) as AnalyzeStreamEvent;
            const shouldStop = onEvent(event);
            if (shouldStop) {
              await reader.cancel();
              return;
            }
          }
          newlineIndex = buffer.indexOf("\n");
        }
      }

      const tail = buffer.trim();
      if (tail) {
        onEvent(JSON.parse(tail) as AnalyzeStreamEvent);
      }
    },
    [],
  );

  const analyze = useCallback(
    async (input: string) => {
      const parsed = parseRepositoryUrl(input);
      if (!parsed.ok) {
        // Field-level validation is enough here; showing the full error card
        // too would duplicate the same message.
        setUrlError(parsed.message);
        setError(null);
        setPhase((current) => (current === "error" ? "idle" : current));
        return;
      }

      setUrlError(null);
      setError(null);
      setSelectedId(null);
      setSearchOpen(false);
      setFocusRequest(null);
      setProgress({
        stage: "validating",
        message: "Validating repository URL",
        percent: 2,
      });
      setActiveRepositoryUrl(parsed.repository.canonicalUrl);
      setPhase("analyzing");
      setResult(null);

      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repositoryUrl: parsed.repository.canonicalUrl }),
          signal: controller.signal,
        });

        if (response.status === 401) {
          window.location.assign("/login?error=session_expired&next=%2F");
          return;
        }

        if (!response.ok) {
          let message = `The analysis request failed (${response.status}).`;
          try {
            const data = (await response.json()) as {
              error?: { message?: string; code?: string };
            };
            if (data.error?.message) message = data.error.message;
          } catch {
            // Keep the status-based fallback message.
          }
          setError({ code: "request_failed", message });
          setPhase("error");
          return;
        }

        let receivedResult = false;
        let receivedError = false;

        await readStream(response, (event) => {
          if (controller.signal.aborted) return true;

          if (event.type === "progress") {
            setProgress(event.progress);
            return;
          }

          if (event.type === "error") {
            receivedError = true;
            setError({ code: event.code, message: event.message });
            setPhase("error");
            return true;
          }

          if (event.type === "result") {
            receivedResult = true;
            setResult(event.result);
            setRepositoryUrl(event.result.repository.url);
            setActiveLanguages(getActiveLanguages(event.result));
            setPhase("ready");
            setProgress({
              stage: "complete",
              message: "Graph ready",
              percent: 100,
            });
            return true;
          }
          return;
        });

        if (!receivedResult && !receivedError) {
          setError({
            code: "empty_response",
            message:
              "The analysis finished without returning a graph. Try again.",
          });
          setPhase("error");
        }
      } catch (requestError) {
        if (controller.signal.aborted) return;
        setError({
          code: "network_error",
          message:
            requestError instanceof Error
              ? requestError.message
              : "LegacyLens could not reach the analysis server.",
        });
        setPhase("error");
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [readStream],
  );

  const submitCurrentUrl = useCallback(() => {
    void analyze(repositoryUrl);
  }, [analyze, repositoryUrl]);

  const tryRepository = useCallback(
    (repo: string) => {
      setRepositoryUrl(repo);
      void analyze(repo);
    },
    [analyze],
  );

  const selectNodeFromSearch = useCallback(
    (node: GraphNode) => {
      setActiveLanguages((current) => {
        if (current.has(node.language)) return current;
        const next = new Set(current);
        next.add(node.language);
        return next;
      });
      setSelectedId(node.id);
      requestFocus(node);
      setSearchOpen(false);
    },
    [requestFocus],
  );

  const navigateToNode = useCallback(
    (node: GraphNode) => {
      selectNodeFromSearch(node);
    },
    [selectNodeFromSearch],
  );

  const toggleLanguage = useCallback((language: FileLanguage) => {
    setActiveLanguages((current) => {
      const next = new Set(current);
      if (next.has(language)) next.delete(language);
      else next.add(language);
      return next;
    });
  }, []);

  const showAllLanguages = useCallback(() => {
    if (!result) return;
    setActiveLanguages(getActiveLanguages(result));
  }, [result]);

  useEffect(() => {
    if (!selectedId || !result) return;
    const node = result.nodes.find((item) => item.id === selectedId);
    if (!node || !activeLanguages.has(node.language)) {
      setSelectedId(null);
    }
  }, [activeLanguages, result, selectedId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "k" && result) {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (
        event.key === "Escape" &&
        !searchOpen &&
        selectedId &&
        document.activeElement?.tagName !== "INPUT"
      ) {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [result, searchOpen, selectedId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return (
    <div className="app-shell">
      <TopNav
        repositoryUrl={repositoryUrl}
        onRepositoryUrlChange={(value) => {
          setRepositoryUrl(value);
          setUrlError(null);
        }}
        onSubmit={submitCurrentUrl}
        isAnalyzing={phase === "analyzing"}
        canSearch={Boolean(result) && phase === "ready"}
        onOpenSearch={() => setSearchOpen(true)}
        urlError={urlError}
        user={user}
      />

      {result && phase === "ready" ? (
        <RepoStrip result={result} onReset={resetAnalysis} />
      ) : null}

      <main className="workspace">
        {phase === "idle" || phase === "error" ? (
          <EmptyState onTryRepository={tryRepository} />
        ) : null}

        {phase === "ready" && result ? (
          <GraphWorkspace
            key={result.id}
            result={result}
            selectedId={selectedId}
            onSelect={setSelectedId}
            activeLanguages={activeLanguages}
            onToggleLanguage={toggleLanguage}
            onShowAllLanguages={showAllLanguages}
            focusRequest={focusRequest}
          />
        ) : null}

        {phase === "analyzing" ? (
          <AnalysisOverlay
            repositoryUrl={activeRepositoryUrl || repositoryUrl}
            progress={progress}
            onCancel={resetAnalysis}
          />
        ) : null}

        {phase === "error" && error ? (
          <ErrorCard
            error={error}
            onRetry={() => void analyze(repositoryUrl)}
            onDismiss={() => {
              setError(null);
              setPhase("idle");
            }}
          />
        ) : null}

        {phase === "ready" && result && selectedNode ? (
          <FileInspector
            result={result}
            node={selectedNode}
            onClose={() => setSelectedId(null)}
            onNavigate={navigateToNode}
            onFocusNode={requestFocus}
          />
        ) : null}
      </main>

      {result ? (
        <SearchDialog
          open={searchOpen}
          nodes={result.nodes}
          selectedId={selectedId}
          onClose={() => setSearchOpen(false)}
          onSelect={selectNodeFromSearch}
        />
      ) : null}
    </div>
  );
}
