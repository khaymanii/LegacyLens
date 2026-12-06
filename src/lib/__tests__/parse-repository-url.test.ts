import { describe, expect, it } from "vitest";

import { parseRepositoryUrl } from "../github/parse-repository-url";

describe("parseRepositoryUrl", () => {
  it("parses a canonical repository URL", () => {
    const result = parseRepositoryUrl("https://github.com/expressjs/express");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.repository).toEqual({
      owner: "expressjs",
      repo: "express",
      ref: undefined,
      canonicalUrl: "https://github.com/expressjs/express",
    });
  });

  it("accepts shorthand and .git suffixes", () => {
    const result = parseRepositoryUrl("facebook/react.git");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.repository.owner).toBe("facebook");
    expect(result.repository.repo).toBe("react");
    expect(result.repository.canonicalUrl).toBe("https://github.com/facebook/react");
  });

  it("keeps a branch from a tree URL", () => {
    const result = parseRepositoryUrl(
      "https://www.github.com/vercel/next.js/tree/canary/packages/next/",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.repository).toEqual({
      owner: "vercel",
      repo: "next.js",
      ref: "canary/packages/next",
      canonicalUrl: "https://github.com/vercel/next.js",
    });
  });

  it("decodes percent-encoded path segments", () => {
    const result = parseRepositoryUrl(
      "https://github.com/my-org/my%2Drepo/tree/feature%2Fgraph",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.repository.repo).toBe("my-repo");
    expect(result.repository.ref).toBe("feature/graph");
  });

  it("rejects empty input", () => {
    const result = parseRepositoryUrl("   ");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/enter a public github repository url/i);
  });

  it("rejects hosts other than github.com", () => {
    const result = parseRepositoryUrl("https://gitlab.com/owner/repo");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/github\.com/i);
  });

  it("rejects URLs without a repository segment", () => {
    const result = parseRepositoryUrl("https://github.com/onlyowner");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/owner\/repository/i);
  });

  it("rejects invalid owner and repository names", () => {
    expect(parseRepositoryUrl("https://github.com/-bad/repo").ok).toBe(false);
    expect(parseRepositoryUrl("https://github.com/owner/repo name").ok).toBe(false);
  });

  it("rejects overlong input", () => {
    const result = parseRepositoryUrl(`https://github.com/owner/${"a".repeat(400)}`);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/too long/i);
  });
});
