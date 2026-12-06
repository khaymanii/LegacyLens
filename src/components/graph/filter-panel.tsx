"use client";

import { Check, X } from "lucide-react";

import { LANGUAGE_META, LANGUAGE_ORDER } from "@/lib/constants";
import type { FileLanguage, GraphGroup } from "@/lib/types";

interface FilterPanelProps {
  languageCounts: Partial<Record<FileLanguage, number>>;
  activeLanguages: Set<FileLanguage>;
  groups: GraphGroup[];
  visibleCount: number;
  totalCount: number;
  onToggleLanguage: (language: FileLanguage) => void;
  onShowAll: () => void;
  onClose?: () => void;
  className?: string;
}

export function FilterPanel({
  languageCounts,
  activeLanguages,
  groups,
  visibleCount,
  totalCount,
  onToggleLanguage,
  onShowAll,
  onClose,
  className = "",
}: FilterPanelProps) {
  const languages = LANGUAGE_ORDER.filter(
    (language) => (languageCounts[language] ?? 0) > 0,
  );
  const topGroups = groups.slice(0, 5);

  return (
    <aside className={`panel filters-panel ${className}`}>
      <div className="panel-heading">
        <span>Filters</span>
        <span className="flex items-center gap-2">
          <span className="count">
            {visibleCount.toLocaleString()} / {totalCount.toLocaleString()}
          </span>
          {onClose ? (
            <button
              type="button"
              className="icon-button mobile-only"
              onClick={onClose}
              aria-label="Close filters"
            >
              <X size={13} />
            </button>
          ) : null}
        </span>
      </div>
      <div className="filters-body">
        <div className="filter-section">
          <div className="filter-label">
            <span>Language</span>
            <button type="button" className="filter-all" onClick={onShowAll}>
              Show all
            </button>
          </div>
          <div className="language-list">
            {languages.map((language) => {
              const meta = LANGUAGE_META[language];
              const active = activeLanguages.has(language);
              return (
                <button
                  key={language}
                  type="button"
                  className={`language-row${active ? "" : " is-off"}`}
                  onClick={() => onToggleLanguage(language)}
                  aria-pressed={active}
                >
                  <span className="checkbox">
                    {active ? <Check size={8} strokeWidth={3} /> : null}
                  </span>
                  <span
                    className="language-dot"
                    style={{
                      color: meta.color,
                      background: meta.color,
                    }}
                  />
                  <span className="language-name">{meta.label}</span>
                  <span className="language-count">
                    {languageCounts[language] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {topGroups.length > 0 ? (
          <div className="filter-section">
            <div className="filter-label">
              <span>Modules</span>
              <span>{groups.length}</span>
            </div>
            <div className="module-list">
              {topGroups.map((group) => (
                <div className="module-row" key={group.id}>
                  <span className="module-mark" />
                  <span className="module-name" title={group.label}>
                    {group.label}
                  </span>
                  <span className="module-count">{group.nodeCount}</span>
                </div>
              ))}
              {groups.length > topGroups.length ? (
                <div className="module-more">
                  +{groups.length - topGroups.length} more modules
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="filter-section">
          <div className="filter-label">
            <span>Legend</span>
          </div>
          <div className="legend">
            <span>
              <i
                style={{
                  width: 6,
                  height: 6,
                  background: "#5eead4",
                  boxShadow: "0 0 6px #5eead4",
                }}
              />
              File
            </span>
            <span>
              <i
                style={{
                  width: 8,
                  height: 8,
                  border: "1px solid #5eead4",
                  background: "transparent",
                }}
              />
              Entry
            </span>
            <span>
              <i
                style={{
                  width: 8,
                  height: 1,
                  borderRadius: 0,
                  background: "#375466",
                }}
              />
              Import
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
