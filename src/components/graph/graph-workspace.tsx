"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AlertTriangle,
  Layers3,
  LocateFixed,
  Orbit,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { LANGUAGE_META } from "@/lib/constants";
import type {
  AnalysisResult,
  AnalysisWarning,
  FileLanguage,
  GraphNode,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { FilterPanel } from "./filter-panel";
import { computeGraphLayout, type Vec3 } from "./graph-layout";

interface ScreenLabel {
  id: string;
  text: string;
  position: Vec3;
  group: boolean;
  selected: boolean;
  color: string;
}

const GraphCanvas = dynamic(() => import("./graph-canvas"), {
  ssr: false,
  loading: () => (
    <div className="graph-loading">
      <span className="spinner" />
      Initializing WebGL
    </div>
  ),
});

export interface FocusRequest {
  nodeId: string;
  token: number;
}

interface GraphWorkspaceProps {
  result: AnalysisResult;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  activeLanguages: Set<FileLanguage>;
  onToggleLanguage: (language: FileLanguage) => void;
  onShowAllLanguages: () => void;
  focusRequest: FocusRequest | null;
}

export function GraphWorkspace({
  result,
  selectedId,
  onSelect,
  activeLanguages,
  onToggleLanguage,
  onShowAllLanguages,
  focusRequest,
}: GraphWorkspaceProps) {
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGroupLabels, setShowGroupLabels] = useState(true);
  const [resetToken, setResetToken] = useState(0);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [dismissedWarnings, setDismissedWarnings] = useState<number[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const labelRefs = useRef(new Map<string, HTMLDivElement>());

  const layout = useMemo(() => computeGraphLayout(result.nodes), [result.nodes]);

  const visibleNodes = useMemo(
    () =>
      result.nodes.filter((node) => activeLanguages.has(node.language)),
    [result.nodes, activeLanguages],
  );

  const visibleIds = useMemo(
    () => new Set(visibleNodes.map((node) => node.id)),
    [visibleNodes],
  );

  const visibleEdges = useMemo(
    () =>
      result.edges.filter(
        (edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target),
      ),
    [result.edges, visibleIds],
  );

  const languageCounts = useMemo(() => {
    const counts: Partial<Record<FileLanguage, number>> = {};
    for (const node of result.nodes) {
      counts[node.language] = (counts[node.language] ?? 0) + 1;
    }
    return counts;
  }, [result.nodes]);

  const visibleGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of visibleNodes) {
      counts.set(node.group, (counts.get(node.group) ?? 0) + 1);
    }
    return result.groups
      .filter((group) => (counts.get(group.id) ?? 0) > 0)
      .map((group) => ({ ...group, nodeCount: counts.get(group.id) ?? 0 }))
      .sort((a, b) => b.nodeCount - a.nodeCount || a.id.localeCompare(b.id));
  }, [result.groups, visibleNodes]);

  const screenLabels = useMemo<ScreenLabel[]>(() => {
    const labels: ScreenLabel[] = [];
    const nodeMap = new Map(visibleNodes.map((node) => [node.id, node]));

    if (showGroupLabels) {
      for (const group of visibleGroups.slice(0, 8)) {
        const position = layout.groupCenters.get(group.id);
        if (!position) continue;
        labels.push({
          id: `group:${group.id}`,
          text: group.label,
          position,
          group: true,
          selected: false,
          color: "#7fa5b8",
        });
      }
    }

    const addNodeLabel = (node: GraphNode, selected: boolean) => {
      const position = layout.positions.get(node.id);
      if (!position) return;
      labels.push({
        id: `node:${node.id}`,
        text: node.name,
        position,
        group: false,
        selected,
        color: selected
          ? "#d9fff9"
          : LANGUAGE_META[node.language].color,
      });
    };

    if (selectedId) {
      const selected = nodeMap.get(selectedId);
      if (selected) {
        addNodeLabel(selected, true);
        const neighbors: GraphNode[] = [];
        const seen = new Set<string>([selectedId]);
        for (const edge of visibleEdges) {
          const neighborId =
            edge.source === selectedId
              ? edge.target
              : edge.target === selectedId
                ? edge.source
                : null;
          if (!neighborId || seen.has(neighborId)) continue;
          seen.add(neighborId);
          const neighbor = nodeMap.get(neighborId);
          if (neighbor) neighbors.push(neighbor);
        }
        neighbors
          .sort(
            (a, b) =>
              b.dependencyCount +
              b.dependentCount -
              (a.dependencyCount + a.dependentCount),
          )
          .slice(0, 8)
          .forEach((neighbor) => addNodeLabel(neighbor, false));
      }
      if (hoveredId && hoveredId !== selectedId && nodeMap.has(hoveredId)) {
        addNodeLabel(nodeMap.get(hoveredId)!, false);
      }
    } else if (hoveredId) {
      const hovered = nodeMap.get(hoveredId);
      if (hovered) addNodeLabel(hovered, false);
    }

    return labels;
  }, [
    hoveredId,
    layout.groupCenters,
    layout.positions,
    selectedId,
    showGroupLabels,
    visibleEdges,
    visibleGroups,
    visibleNodes,
  ]);

  const labelPositions = useMemo(
    () =>
      new Map(
        screenLabels.map((label) => [
          label.id,
          label.position,
        ]),
      ),
    [screenLabels],
  );

  const handleHover = useCallback((id: string | null) => {
    setHoveredId((current) => (current === id ? current : id));
  }, []);

  const warnings = result.warnings.filter(
    (_warning, index) => !dismissedWarnings.includes(index),
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileFiltersOpen(false);
        setAutoRotate(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [mobileFiltersOpen]);

  return (
    <div className="graph-shell">
      <div className="graph-canvas-layer" aria-label="Interactive 3D dependency graph">
        <GraphCanvas
          nodes={visibleNodes}
          edges={visibleEdges}
          layout={layout}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onHover={handleHover}
          onSelect={onSelect}
          focusRequest={focusRequest}
          resetToken={resetToken}
          autoRotate={autoRotate}
          labelRefs={labelRefs}
          labelPositions={labelPositions}
        />
      </div>

      <div className="graph-vignette" />

      <div className="graph-label-layer" aria-hidden="true">
        {screenLabels.map((label) => (
          <div
            key={label.id}
            ref={(element) => {
              if (element) labelRefs.current.set(label.id, element);
              else labelRefs.current.delete(label.id);
            }}
            className={cn(
              "graph-label",
              label.group && "is-group",
              label.selected && "is-selected",
            )}
          >
            <span
              className="label-dot"
              style={{ color: label.color, background: label.color }}
            />
            {label.text}
          </div>
        ))}
      </div>

      <FilterPanel
        languageCounts={languageCounts}
        activeLanguages={activeLanguages}
        groups={result.groups}
        visibleCount={visibleNodes.length}
        totalCount={result.nodes.length}
        onToggleLanguage={onToggleLanguage}
        onShowAll={onShowAllLanguages}
      />

      <div className="graph-hint">
        <span>Drag to orbit</span>
        <span className="text-[#334252]">·</span>
        <span>Scroll to zoom</span>
        <span className="text-[#334252]">·</span>
        <span>Right-drag to pan</span>
        {selectedId ? (
          <>
            <span className="text-[#334252]">·</span>
            <kbd>Esc</kbd>
            <span>Clear</span>
          </>
        ) : null}
      </div>

      <div className="panel graph-toolbar">
        <button
          type="button"
          className="tool-button"
          onClick={() => setResetToken((value) => value + 1)}
          title="Reset camera"
        >
          <LocateFixed size={13} />
          <span className="hidden sm:inline">Reset view</span>
        </button>
        <button
          type="button"
          className={cn("tool-button", autoRotate && "is-active")}
          onClick={() => setAutoRotate((value) => !value)}
          title="Toggle auto-orbit"
          aria-pressed={autoRotate}
        >
          <Orbit size={13} />
          <span className="hidden md:inline">Auto-orbit</span>
        </button>
        <button
          type="button"
          className={cn("tool-button", showGroupLabels && "is-active")}
          onClick={() => setShowGroupLabels((value) => !value)}
          title="Toggle module labels"
          aria-pressed={showGroupLabels}
        >
          <Layers3 size={13} />
          <span className="hidden md:inline">Modules</span>
        </button>
        <span className="tool-divider" />
        <button
          type="button"
          className="tool-button mobile-only"
          onClick={() => setMobileFiltersOpen(true)}
          title="Open filters"
        >
          <SlidersHorizontal size={13} />
          Filters
        </button>
      </div>

      {visibleNodes.length === 0 ? (
        <div className="panel filtered-empty">
          <div className="filtered-empty-icon">
            <SlidersHorizontal size={17} />
          </div>
          <div>
            <h3>No files match the current filters</h3>
            <p>Turn a language back on to bring its nodes back into view.</p>
          </div>
          <button
            type="button"
            className="button-secondary"
            onClick={onShowAllLanguages}
          >
            Show all files
          </button>
        </div>
      ) : null}

      {warnings.length > 0 ? (
        <div className="warning-stack">
          {warnings.map((warning, index) => (
            <WarningNote
              key={`${warning.code}-${index}`}
              warning={warning}
              onDismiss={() =>
                setDismissedWarnings((current) => [
                  ...current,
                  result.warnings.indexOf(warning),
                ])
              }
            />
          ))}
        </div>
      ) : null}

      <div className="graph-meta">
        <span className="live-dot" />
        <span>
          {visibleNodes.length.toLocaleString()} nodes /{" "}
          {visibleEdges.length.toLocaleString()} edges
        </span>
      </div>

      {mobileFiltersOpen ? (
        <div
          className="drawer-backdrop"
          role="presentation"
          onClick={() => setMobileFiltersOpen(false)}
        >
          <div onClick={(event) => event.stopPropagation()}>
            <FilterPanel
              className="is-mobile-open"
              languageCounts={languageCounts}
              activeLanguages={activeLanguages}
              groups={result.groups}
              visibleCount={visibleNodes.length}
              totalCount={result.nodes.length}
              onToggleLanguage={onToggleLanguage}
              onShowAll={onShowAllLanguages}
              onClose={() => setMobileFiltersOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function WarningNote({
  warning,
  onDismiss,
}: {
  warning: AnalysisWarning;
  onDismiss: () => void;
}) {
  return (
    <div className="warning-note">
      <AlertTriangle size={11} />
      <span>{warning.message}</span>
      <button
        type="button"
        className="ml-auto shrink-0 text-[#8b7b51] hover:text-[#e9d59c]"
        onClick={onDismiss}
        aria-label="Dismiss analysis note"
      >
        <X size={11} />
      </button>
    </div>
  );
}
