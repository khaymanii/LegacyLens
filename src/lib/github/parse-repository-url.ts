const OWNER_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const REPO_PATTERN = /^[a-zA-Z0-9._-]{1,100}$/;

export interface ParsedRepositoryUrl {
  owner: string;
  repo: string;
  ref?: string;
  canonicalUrl: string;
}

export type RepositoryUrlParseResult =
  | { ok: true; repository: ParsedRepositoryUrl }
  | { ok: false; message: string };

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Accepts github.com repository URLs in the common shapes developers paste:
 * https://github.com/owner/repo, owner/repo, with .git, or with a trailing
 * /tree/<branch> segment.
 */
export function parseRepositoryUrl(
  rawInput: string,
): RepositoryUrlParseResult {
  const input = rawInput.trim();

  if (!input) {
    return {
      ok: false,
      message: "Enter a public GitHub repository URL.",
    };
  }

  if (input.length > 300) {
    return { ok: false, message: "That repository URL is too long." };
  }

  let candidate = input;
  if (!/^https?:\/\//i.test(candidate)) {
    // Bare "owner/repo" input is a common paste. Only add the host when the
    // input does not already start with github.com.
    candidate = /^(?:www\.)?github\.com(?:\/|$)/i.test(candidate)
      ? `https://${candidate}`
      : `https://github.com/${candidate}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return {
      ok: false,
      message: "That does not look like a valid URL.",
    };
  }

  if (!["github.com", "www.github.com"].includes(url.hostname.toLowerCase())) {
    return {
      ok: false,
      message: "LegacyLens currently supports github.com repositories only.",
    };
  }

  const segments = url.pathname
    .split("/")
    .filter(Boolean)
    .map(safeDecode);

  if (segments.length < 2) {
    return {
      ok: false,
      message: "Use a repository URL such as github.com/owner/repository.",
    };
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");

  if (!OWNER_PATTERN.test(owner) || !REPO_PATTERN.test(repo)) {
    return {
      ok: false,
      message: "The repository owner or name is not valid.",
    };
  }

  let ref: string | undefined;
  if (segments[2] === "tree" && segments.length > 3) {
    ref = segments.slice(3).join("/");
  }

  return {
    ok: true,
    repository: {
      owner,
      repo,
      ref,
      canonicalUrl: `https://github.com/${owner}/${repo}`,
    },
  };
}
