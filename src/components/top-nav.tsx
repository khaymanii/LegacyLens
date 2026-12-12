"use client";

import {
  ArrowRight,
  Code2,
  Loader2,
  Search,
  ShieldCheck,
} from "lucide-react";

import type { AuthUser } from "@/lib/auth/types";
import { UserMenu } from "./auth/user-menu";
import { LensMark } from "./lens-mark";

interface TopNavProps {
  repositoryUrl: string;
  onRepositoryUrlChange: (value: string) => void;
  onSubmit: () => void;
  isAnalyzing: boolean;
  canSearch: boolean;
  onOpenSearch: () => void;
  urlError: string | null;
  user: AuthUser;
}

export function TopNav({
  repositoryUrl,
  onRepositoryUrlChange,
  onSubmit,
  isAnalyzing,
  canSearch,
  onOpenSearch,
  urlError,
  user,
}: TopNavProps) {
  return (
    <header className="top-nav">
      <div className="brand">
        <div className="brand-mark">
          <LensMark className="h-[17px] w-[17px] text-[#5eead4]" />
        </div>
        <div>
          <div className="brand-name">
            Legacy<span>Lens</span>
          </div>
          <div className="brand-tagline">See the architecture</div>
        </div>
      </div>

      <form
        className="repo-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <div className={`input-shell${urlError ? " is-invalid" : ""}`}>
          <Code2 size={14} className="shrink-0 text-[#5b6b7e]" aria-hidden />
          <input
            value={repositoryUrl}
            onChange={(event) => onRepositoryUrlChange(event.target.value)}
            placeholder="github.com/owner/repository"
            aria-label="Public GitHub repository URL"
            aria-invalid={Boolean(urlError)}
            autoComplete="off"
            spellCheck={false}
            disabled={isAnalyzing}
          />
          <kbd className="hidden shrink-0 text-[8px] text-[#465668] sm:inline">
            ↵
          </kbd>
        </div>
        {urlError ? (
          <div className="form-error" role="alert">
            {urlError}
          </div>
        ) : null}
        <button
          type="submit"
          className="analyze-button"
          disabled={isAnalyzing}
        >
          {isAnalyzing ? (
            <Loader2 size={13} className="animate-spin" aria-hidden />
          ) : (
            <ArrowRight size={13} aria-hidden />
          )}
          <span>{isAnalyzing ? "Analyzing" : "Analyze"}</span>
        </button>
      </form>

      <div className="nav-actions">
        <button
          type="button"
          className="search-trigger"
          onClick={onOpenSearch}
          disabled={!canSearch}
          aria-label="Search files"
          title={canSearch ? "Search files (Ctrl/Cmd+K)" : "Analyze a repository first"}
        >
          <Search size={13} aria-hidden />
          <span>Search files</span>
          <kbd className="shrink-0 rounded border border-[#24303e] px-1 py-px font-mono text-[8px] text-[#596a7e]">
            ⌘K
          </kbd>
        </button>
        <div className="local-badge" title="No AI services or coding agents are used">
          <ShieldCheck size={12} aria-hidden />
          <span>Deterministic</span>
        </div>
        <UserMenu user={user} />
      </div>
    </header>
  );
}
