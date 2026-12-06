"use client";

import { Braces, MousePointer2 } from "lucide-react";

import { LensMark } from "./lens-mark";

const EXAMPLE_REPOSITORIES = [
  "facebook/react",
  "vercel/next.js",
  "tailwindlabs/tailwindcss",
  "expressjs/express",
];

export function EmptyState({
  onTryRepository,
}: {
  onTryRepository: (url: string) => void;
}) {
  return (
    <div className="empty-state">
      <div className="empty-grid">
        <div className="empty-content">
          <div className="eyebrow">Repository intelligence / no AI required</div>
          <h1 className="empty-title">
            See the shape of
            <br />
            <em>your codebase.</em>
          </h1>
          <p className="empty-description">
            Paste a public GitHub repository. LegacyLens fetches the source,
            parses real imports with the TypeScript compiler, and renders the
            architecture as a navigable 3D graph.
          </p>

          <div className="empty-steps" aria-label="How it works">
            <div className="empty-step">
              <strong>01</strong>
              Fetch repository
            </div>
            <div className="empty-step">
              <strong>02</strong>
              Parse imports
            </div>
            <div className="empty-step">
              <strong>03</strong>
              Explore in 3D
            </div>
          </div>

          <div className="try-repos">
            <span className="try-repos-label">Try</span>
            {EXAMPLE_REPOSITORIES.map((repo) => (
              <button
                key={repo}
                type="button"
                className="try-repo"
                onClick={() => onTryRepository(repo)}
              >
                {repo}
              </button>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[8px] uppercase tracking-[0.1em] text-[#485769]">
            <span className="inline-flex items-center gap-1.5">
              <Braces size={10} />
              JS / TS / JSX / TSX
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MousePointer2 size={10} />
              AST-parsed dependencies
            </span>
          </div>
        </div>

        <div className="empty-visual" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />

          <span className="orbit-node n" />
          <span className="orbit-node ne" />
          <span className="orbit-node e" />
          <span className="orbit-node se" />
          <span className="orbit-node s" />
          <span className="orbit-node sw" />
          <span className="orbit-node w" />
          <span className="orbit-node nw" />

          <div className="visual-core">
            <LensMark className="h-9 w-9" />
          </div>
          <div className="visual-caption">3D dependency field</div>
        </div>
      </div>
    </div>
  );
}
