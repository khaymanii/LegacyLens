import {
  Boxes,
  GitBranch,
  GitFork,
  Network,
  RotateCcw,
  Scale,
  Star,
} from "lucide-react";

import type { AnalysisResult } from "@/lib/types";
import { formatCompactNumber } from "@/lib/utils";
import { GithubMark } from "./github-mark";

export function RepoStrip({
  result,
  onReset,
}: {
  result: AnalysisResult;
  onReset: () => void;
}) {
  const { repository, stats } = result;

  return (
    <div className="repo-strip" aria-label="Repository information">
      <a
        className="repo-link"
        href={repository.url}
        target="_blank"
        rel="noreferrer"
      >
        <GithubMark className="h-3 w-3" />
        {repository.fullName}
      </a>
      {repository.description ? (
        <>
          <span className="strip-separator" />
          <span className="repo-description">{repository.description}</span>
        </>
      ) : null}
      <span className="strip-spacer" />
      <span className="strip-badge">
        <GitBranch size={9} />
        {repository.defaultBranch}
      </span>
      <span className="strip-stat">
        <Star size={9} />
        {formatCompactNumber(repository.stars)}
      </span>
      <span className="strip-stat">
        <GitFork size={9} />
        {formatCompactNumber(repository.forks)}
      </span>
      {repository.license ? (
        <span className="strip-stat">
          <Scale size={9} />
          {repository.license}
        </span>
      ) : null}
      <span className="strip-separator" />
      <span className="strip-stat">
        <Boxes size={9} />
        {stats.graphNodes.toLocaleString()} files
      </span>
      <span className="strip-stat">
        <Network size={9} />
        {stats.graphEdges.toLocaleString()} edges
      </span>
      <button
        type="button"
        className="strip-reset"
        onClick={onReset}
        title="Clear this analysis"
      >
        <RotateCcw size={9} />
        Reset
      </button>
    </div>
  );
}
