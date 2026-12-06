"use client";

import { Check, X } from "lucide-react";

import type { AnalysisProgress } from "@/lib/types";

const STAGES: Array<{
  key: AnalysisProgress["stage"];
  label: string;
}> = [
  { key: "validating", label: "Validate repository" },
  { key: "metadata", label: "Resolve branch & metadata" },
  { key: "downloading", label: "Download source archive" },
  { key: "extracting", label: "Extract supported files" },
  { key: "parsing", label: "Parse imports with TypeScript" },
  { key: "resolving", label: "Resolve internal modules" },
  { key: "graphing", label: "Build the 3D graph" },
];

function stageIndex(stage: AnalysisProgress["stage"]): number {
  if (stage === "complete") return STAGES.length;
  const index = STAGES.findIndex((item) => item.key === stage);
  return index === -1 ? 0 : index;
}

export function AnalysisOverlay({
  repositoryUrl,
  progress,
  onCancel,
}: {
  repositoryUrl: string;
  progress: AnalysisProgress | null;
  onCancel: () => void;
}) {
  const current = progress?.stage ?? "validating";
  const index = stageIndex(current);
  const percent = progress?.percent ?? 2;

  return (
    <div className="analysis-overlay" role="dialog" aria-modal="true">
      <section className="panel analysis-card" aria-label="Repository analysis progress">
        <div className="analysis-head">
          <div className="analysis-kicker">
            <span className="spinner" />
            Analyzing repository
          </div>
          <h2 className="analysis-title">Mapping the architecture</h2>
          <div className="analysis-repo">
            <span>{repositoryUrl}</span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label="Analysis progress"
          >
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <div className="analysis-progress-label">
            <span>{progress?.message ?? "Starting analysis"}</span>
            <span>{Math.round(percent)}%</span>
          </div>
        </div>

        <div className="stage-list">
          {STAGES.map((stage, stagePosition) => {
            const done = index > stagePosition;
            const active = index === stagePosition;
            return (
              <div
                key={stage.key}
                className={`stage-row${active ? " is-active" : ""}${done ? " is-done" : ""}`}
              >
                <span className="stage-marker">
                  {done ? <Check size={9} strokeWidth={2.5} /> : stagePosition + 1}
                </span>
                <span>{stage.label}</span>
                {active ? (
                  <span className="stage-message ml-auto">
                    {progress?.message}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="analysis-foot">
          <span>AST-based analysis · no AI · no API key</span>
          <button type="button" className="analysis-cancel" onClick={onCancel}>
            <X size={9} className="mr-1 inline" />
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}
