"use client";

import { useEffect, useMemo, useState } from "react";

import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  CornerDownRight,
  ExternalLink,
  FileCode2,
  Focus,
  X,
} from "lucide-react";

import { LANGUAGE_META } from "@/lib/constants";
import type { AnalysisResult, GraphNode } from "@/lib/types";
import {
  buildAdjacency,
  cn,
  formatBytes,
  getDirectoryLabel,
} from "@/lib/utils";
import { SourcePreview } from "./source-preview";

interface FileInspectorProps {
  result: AnalysisResult;
  node: GraphNode;
  onClose: () => void;
  onNavigate: (node: GraphNode) => void;
  onFocusNode: (node: GraphNode) => void;
}

type InspectorTab = "overview" | "source";

function languageBadge(language: GraphNode["language"]): string {
  return LANGUAGE_META[language].label;
}

export function FileInspector({
  result,
  node,
  onClose,
  onNavigate,
  onFocusNode,
}: FileInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>("overview");
  const [copied, setCopied] = useState(false);

  const adjacency = useMemo(
    () => buildAdjacency(result.nodes, result.edges),
    [result.nodes, result.edges],
  );

  const dependencies = useMemo(
    () =>
      (adjacency.dependencies.get(node.id) ?? [])
        .map((id) => adjacency.nodeMap.get(id))
        .filter((item): item is GraphNode => Boolean(item)),
    [adjacency, node.id],
  );

  const dependents = useMemo(
    () =>
      (adjacency.dependents.get(node.id) ?? [])
        .map((id) => adjacency.nodeMap.get(id))
        .filter((item): item is GraphNode => Boolean(item)),
    [adjacency, node.id],
  );

  useEffect(() => {
    setTab("overview");
  }, [node.id]);

  useEffect(() => {
    setCopied(false);
  }, [node.id]);

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(node.path);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const githubUrl = useMemo(() => {
    const ref = result.repository.defaultBranch
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    const path = node.path
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    return `${result.repository.url}/blob/${ref}/${path}`;
  }, [node.path, result.repository]);

  return (
    <aside className="panel inspector" aria-label={`File inspector for ${node.name}`}>
      <div className="inspector-head">
        <div className="inspector-kicker">
          <span>File inspector</span>
          <span className="lang">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{
                background: LANGUAGE_META[node.language].color,
                boxShadow: `0 0 6px ${LANGUAGE_META[node.language].color}`,
              }}
            />
            {languageBadge(node.language)}
          </span>
        </div>

        <div className="inspector-title-row">
          <div
            className="inspector-file-icon"
            style={{
              color: LANGUAGE_META[node.language].color,
              borderColor: `${LANGUAGE_META[node.language].color}2a`,
              background: `${LANGUAGE_META[node.language].color}0b`,
            }}
          >
            <FileCode2 size={16} />
          </div>
          <div className="inspector-title">
            <h2 title={node.name}>{node.name}</h2>
            <div className="inspector-path" title={node.path}>
              <span>{node.path}</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close inspector"
          >
            <X size={14} />
          </button>
        </div>

        <div className="inspector-stats">
          <div className="inspector-stat">
            <label>Imports</label>
            <strong>{node.dependencyCount}</strong>
            <small>direct</small>
          </div>
          <div className="inspector-stat">
            <label>Imported by</label>
            <strong>{node.dependentCount}</strong>
            <small>files</small>
          </div>
          <div className="inspector-stat">
            <label>File size</label>
            <strong className="text-[11px]">{formatBytes(node.size)}</strong>
          </div>
        </div>

        <div className="inspector-actions">
          <button
            type="button"
            className="ghost-button"
            onClick={() => onFocusNode(node)}
          >
            <Focus size={11} />
            Focus in graph
          </button>
          <button type="button" className="ghost-button" onClick={copyPath}>
            {copied ? <Check size={11} /> : <Copy size={11} />}
            {copied ? "Copied" : "Copy path"}
          </button>
          <a
            className="ghost-button ml-auto"
            href={githubUrl}
            target="_blank"
            rel="noreferrer"
            title="Open this file on GitHub"
          >
            <ExternalLink size={11} />
          </a>
        </div>
      </div>

      <div className="inspector-tabs" role="tablist" aria-label="File details">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "overview"}
          className={cn("inspector-tab", tab === "overview" && "is-active")}
          onClick={() => setTab("overview")}
        >
          Overview
          <span className="tab-count">
            {dependencies.length + dependents.length}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "source"}
          className={cn("inspector-tab", tab === "source" && "is-active")}
          onClick={() => setTab("source")}
        >
          Source
        </button>
        <span className="ml-auto pr-1 font-mono text-[7px] uppercase tracking-[0.1em] text-[#415064]">
          {node.groupLabel}
        </span>
      </div>

      <div className="inspector-body">
        {tab === "overview" ? (
          <>
            <DependencySection
              title="Imports"
              description="Files this file depends on"
              items={dependencies}
              emptyText="No internal imports resolve to files in this graph."
              onNavigate={onNavigate}
              icon="outgoing"
            />
            <DependencySection
              title="Imported by"
              description="Files that depend on this file"
              items={dependents}
              emptyText="No other graph files import this file."
              onNavigate={onNavigate}
              icon="incoming"
            />

            <details className="insight">
              <summary>
                <CornerDownRight size={10} />
                File details
              </summary>
              <div className="insight-body">
                <div className="detail-grid">
                  <span>Path</span>
                  <code>{node.path}</code>
                  <span>Module</span>
                  <code>{node.group}</code>
                  <span>Extension</span>
                  <code>.{node.extension || "file"}</code>
                  <span>Entry point</span>
                  <code>{node.isEntry ? "Yes" : "No"}</code>
                </div>
              </div>
            </details>
          </>
        ) : (
          <SourcePreview
            analysisId={result.id}
            repository={result.repository}
            path={node.path}
            language={node.language}
          />
        )}
      </div>
    </aside>
  );
}

function DependencySection({
  title,
  description,
  items,
  emptyText,
  onNavigate,
  icon,
}: {
  title: string;
  description: string;
  items: GraphNode[];
  emptyText: string;
  onNavigate: (node: GraphNode) => void;
  icon: "outgoing" | "incoming";
}) {
  return (
    <section className="dep-section">
      <div className="dep-section-heading">
        <span className="inline-flex items-center gap-1.5">
          {icon === "outgoing" ? (
            <ArrowUpRight size={10} />
          ) : (
            <ArrowLeft size={10} />
          )}
          {title}
        </span>
        <span>{items.length}</span>
      </div>
      <div className="dep-section-description">{description}</div>
      {items.length === 0 ? (
        <div className="inspector-empty">{emptyText}</div>
      ) : (
        <div className="dependency-list">
          {items.map((item) => (
            <button
              type="button"
              className="dependency-row"
              key={item.id}
              onClick={() => onNavigate(item)}
              title={item.path}
            >
              <span
                className="dep-icon"
                style={{ color: LANGUAGE_META[item.language].color }}
              >
                <FileCode2 size={11} />
              </span>
              <span className="dep-main">
                <span className="dep-name">{item.name}</span>
                <span className="dep-path">{getDirectoryLabel(item.path)}</span>
              </span>
              <span className="dep-arrow">
                <CornerDownRight size={11} />
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
