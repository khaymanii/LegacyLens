"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { CornerDownRight, FileCode2, Search } from "lucide-react";

import { LANGUAGE_META } from "@/lib/constants";
import type { GraphNode } from "@/lib/types";
import { cn, highlightMatch } from "@/lib/utils";

interface SearchDialogProps {
  open: boolean;
  nodes: GraphNode[];
  selectedId: string | null;
  onClose: () => void;
  onSelect: (node: GraphNode) => void;
}

interface SearchResult {
  node: GraphNode;
  score: number;
}

function searchNodes(nodes: GraphNode[], query: string): SearchResult[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [...nodes]
      .sort(
        (a, b) =>
          b.dependencyCount +
          b.dependentCount -
          (a.dependencyCount + a.dependentCount),
      )
      .slice(0, 10)
      .map((node) => ({ node, score: 0 }));
  }

  return nodes
    .map((node) => {
      const name = node.name.toLowerCase();
      const path = node.path.toLowerCase();
      const group = node.group.toLowerCase();
      let score = 0;

      if (name === normalized) score += 120;
      else if (name.startsWith(normalized)) score += 90;
      else if (name.includes(normalized)) score += 65;
      if (path.startsWith(normalized)) score += 50;
      else if (path.includes(normalized)) score += 35;
      if (group.includes(normalized)) score += 22;
      if (!score) return null;
      score += Math.min(
        10,
        node.dependencyCount + node.dependentCount,
      );
      return { node, score };
    })
    .filter((result): result is SearchResult => result !== null)
    .sort(
      (a, b) =>
        b.score - a.score || a.node.path.localeCompare(b.node.path),
    )
    .slice(0, 14);
}

export function SearchDialog({
  open,
  nodes,
  selectedId,
  onClose,
  onSelect,
}: SearchDialogProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => searchNodes(nodes, query), [nodes, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = originalOverflow;
    };
  }, [open]);

  useEffect(() => {
    setActiveIndex((index) =>
      results.length === 0 ? 0 : Math.min(index, results.length - 1),
    );
  }, [results.length]);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector<HTMLElement>(
      `[data-result-index="${activeIndex}"]`,
    );
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  if (!open) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        results.length === 0 ? 0 : (index + 1) % results.length,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) =>
        results.length === 0
          ? 0
          : (index - 1 + results.length) % results.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const result = results[activeIndex];
      if (result) {
        onSelect(result.node);
        onClose();
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="search-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Search files"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="panel search-dialog">
        <div className="search-input-row">
          <Search size={16} className="shrink-0 text-[#5c6d80]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search by file name, path, or module..."
            aria-label="Search files by name, path, or module"
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="button"
            className="search-esc"
            onClick={onClose}
            aria-label="Close search"
          >
            ESC
          </button>
        </div>

        <div className="search-results" ref={listRef}>
          <div className="search-section-label">
            {query.trim() ? "Matches" : "Most connected files"}
          </div>
          {results.length === 0 ? (
            <div className="search-empty">
              No files match &ldquo;{query.trim()}&rdquo;. Try a file name or
              folder.
            </div>
          ) : (
            results.map(({ node }, index) => {
              const parts = highlightMatch(node.name, query);
              return (
                <button
                  key={node.id}
                  type="button"
                  data-result-index={index}
                  className={cn(
                    "search-result",
                    index === activeIndex && "is-active",
                    node.id === selectedId && "is-selected",
                  )}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    onSelect(node);
                    onClose();
                  }}
                >
                  <span
                    className="result-icon"
                    style={{
                      color: LANGUAGE_META[node.language].color,
                      borderColor: `${LANGUAGE_META[node.language].color}30`,
                      background: `${LANGUAGE_META[node.language].color}0c`,
                    }}
                  >
                    <FileCode2 size={13} />
                  </span>
                  <span className="result-body">
                    <span className="result-name">
                      {parts.map((part, partIndex) =>
                        part.match ? (
                          <mark key={partIndex}>{part.value}</mark>
                        ) : (
                          <span key={partIndex}>{part.value}</span>
                        ),
                      )}
                      {node.isEntry ? (
                        <span className="rounded border border-[#243844] px-1 py-px font-mono text-[7px] uppercase tracking-wider text-[#647789]">
                          entry
                        </span>
                      ) : null}
                    </span>
                    <span className="result-path">{node.path}</span>
                  </span>
                  <span className="result-meta">
                    <span>{node.dependencyCount} dep</span>
                    <span>{node.dependentCount} refs</span>
                    <CornerDownRight size={11} className="opacity-50" />
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="search-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            Navigate
          </span>
          <span>
            <kbd>↵</kbd>
            Open
          </span>
          <span>
            <kbd>esc</kbd>
            Close
          </span>
          <span className="ml-auto">
            {nodes.length.toLocaleString()} graph nodes
          </span>
        </div>
      </div>
    </div>
  );
}
