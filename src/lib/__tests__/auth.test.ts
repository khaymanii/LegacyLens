import { describe, expect, it } from "vitest";

import {
  getAuthConfig,
  getRedirectUri,
  parseDomainAllowlist,
  parseEmailAllowlist,
} from "@/lib/auth/config";
import { AuthError } from "@/lib/auth/errors";
import {
  buildGoogleAuthorizationUrl,
  createUserFromGoogleProfile,
} from "@/lib/auth/oauth";
import {
  createOAuthState,
  oauthCookieName,
  readOAuthState,
  verifyOAuthState,
} from "@/lib/auth/oauth-state";
import {
  generateSessionToken,
  hashSessionToken,
  isValidSessionToken,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
} from "@/lib/auth/session-cookie";
import type { AuthConfig, AuthUser } from "@/lib/auth/types";
import { safeNextPath } from "@/lib/auth/url";
import { getDatabaseUrl } from "@/lib/db/config";

const SECRET = "a-secure-test-secret-that-is-long-enough";
const USER: AuthUser = {
  sub: "google-user-123",
  email: "dev@example.com",
  name: "Dev Example",
  picture: "https://lh3.googleusercontent.com/a/test=s96-c",
};

function config(overrides: Partial<AuthConfig> = {}): AuthConfig {
  return {
    clientId: "client.apps.googleusercontent.com",
    clientSecret: "client-secret",
    sessionSecret: SECRET,
    configuredOrigin: "http://localhost:3000",
    allowedEmails: new Set<string>(),
    allowedDomains: new Set<string>(),
    ...overrides,
  };
}

describe("server-side session tokens", () => {
  it("generates opaque 256-bit tokens", () => {
    const token = generateSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isValidSessionToken(token)).toBe(true);
    expect(isValidSessionToken("short")).toBe(false);
    expect(isValidSessionToken(`${token}!`)).toBe(false);
  });

  it("hashes tokens for storage without retaining the raw value", () => {
    const token = generateSessionToken();
    const hash = hashSessionToken(token);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashSessionToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
    expect(hashSessionToken(generateSessionToken())).not.toBe(hash);
  });

  it("uses a secure, HTTP-only cookie with a seven-day lifetime", () => {
    expect(sessionCookieOptions("http://localhost:3000")).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    expect(sessionCookieOptions("https://legacylens.example").secure).toBe(
      true,
    );
  });
});

describe("database configuration", () => {
  it("accepts PostgreSQL connection strings", () => {
    const url = "postgres://user:pass@localhost:5432/legacylens";
    expect(getDatabaseUrl({ DATABASE_URL: url })).toBe(url);
    expect(
      getDatabaseUrl({ DATABASE_URL: "postgresql://localhost/legacylens" }),
    ).toBe("postgresql://localhost/legacylens");
  });

  it("rejects missing, malformed, or non-PostgreSQL URLs", () => {
    expect(getDatabaseUrl({})).toBeNull();
    expect(getDatabaseUrl({ DATABASE_URL: "   " })).toBeNull();
    expect(getDatabaseUrl({ DATABASE_URL: "not a url" })).toBeNull();
    expect(
      getDatabaseUrl({ DATABASE_URL: "mysql://localhost/legacylens" }),
    ).toBeNull();
  });
});

describe("OAuth state", () => {
  it("round-trips a state value and PKCE verifier", () => {
    const created = createOAuthState({
      next: "/repo?tab=source",
      redirectUri: getRedirectUri("http://localhost:3000"),
      secret: SECRET,
      now: 1_000,
    });
    const payload = readOAuthState(created.cookieValue, SECRET, 2_000);

    expect(payload).not.toBeNull();
    expect(payload?.next).toBe("/repo?tab=source");
    expect(payload?.verifier).toBeTruthy();
    expect(created.codeChallenge).toBeTruthy();
    expect(verifyOAuthState(created.state, payload)).toBe(true);
    expect(oauthCookieName(created.state)).toBe(created.cookieName);
  });

  it("rejects expired or mismatched state", () => {
    const created = createOAuthState({
      next: "/",
      redirectUri: getRedirectUri("http://localhost:3000"),
      secret: SECRET,
      now: 1_000,
    });
    const payload = readOAuthState(created.cookieValue, SECRET, 2_000);

    expect(
      readOAuthState(created.cookieValue, SECRET, 1_000 + 11 * 60 * 1_000),
    ).toBeNull();
    expect(verifyOAuthState("a".repeat(32), payload)).toBe(false);
  });

  it("sanitizes an unsafe return path when creating state", () => {
    const created = createOAuthState({
      next: "//evil.example",
      redirectUri: getRedirectUri("http://localhost:3000"),
      secret: SECRET,
    });
    expect(created.next).toBe("/");
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/", "/"],
    ["/repo?tab=source#lines", "/repo?tab=source#lines"],
    ["/loginx", "/loginx"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/login", "/"],
    ["/api/analyze", "/"],
    ["", "/"],
  ])("maps %j to %j", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it("rejects overlong redirect paths", () => {
    expect(safeNextPath(`/${"a".repeat(3_000)}`)).toBe("/");
  });
});

describe("Google profile normalization", () => {
  it("accepts a verified profile and sanitizes fields", () => {
    const user = createUserFromGoogleProfile(
      {
        sub: "  google-user-123  ",
        email: "  Dev@Example.com ",
        email_verified: true,
        name: "  Dev   Example  ",
        picture: "https://lh3.googleusercontent.com/a/test=s96-c",
      },
      config(),
    );

    expect(user).toEqual(USER);
  });

  it("rejects unverified email addresses", () => {
    expect(() =>
      createUserFromGoogleProfile(
        {
          sub: "google-user-123",
          email: "dev@example.com",
          email_verified: false,
        },
        config(),
      ),
    ).toThrowError(
      expect.objectContaining({ code: "email_unverified" }),
    );
  });

  it("rejects profiles missing a stable subject", () => {
    expect(() =>
      createUserFromGoogleProfile(
        { email: "dev@example.com", email_verified: true },
        config(),
      ),
    ).toThrowError(expect.objectContaining({ code: "profile_invalid" }));
  });

  it("enforces email and domain allowlists", () => {
    const allowedByEmail = createUserFromGoogleProfile(
      { sub: "1", email: "dev@example.com", email_verified: true },
      config({ allowedEmails: new Set(["dev@example.com"]) }),
    );
    expect(allowedByEmail.email).toBe("dev@example.com");

    const allowedByDomain = createUserFromGoogleProfile(
      { sub: "1", email: "dev@example.com", email_verified: true },
      config({ allowedDomains: new Set(["example.com"]) }),
    );
    expect(allowedByDomain.email).toBe("dev@example.com");

    expect(() =>
      createUserFromGoogleProfile(
        { sub: "1", email: "dev@other.example", email_verified: true },
        config({ allowedDomains: new Set(["example.com"]) }),
      ),
    ).toThrowError(expect.objectContaining({ code: "not_allowed" }));
  });

  it("drops profile images that are not hosted by Google", () => {
    const user = createUserFromGoogleProfile(
      {
        sub: "1",
        email: "dev@example.com",
        email_verified: true,
        picture: "https://evil.example/avatar.png",
      },
      config(),
    );
    expect(user.picture).toBeNull();
  });
});

describe("auth configuration", () => {
  it("accepts a complete environment", () => {
    const result = getAuthConfig({
      GOOGLE_CLIENT_ID: "client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "client-secret",
      AUTH_SECRET: SECRET,
      DATABASE_URL: "postgres://legacylens:legacylens@localhost:5432/legacylens",
      AUTH_URL: "http://localhost:3000/",
      AUTH_ALLOWED_EMAILS: "Dev@Example.com, teammate@example.com",
      AUTH_ALLOWED_DOMAINS: "@example.com, other.example",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.configuredOrigin).toBe("http://localhost:3000");
    expect([...result.config.allowedEmails]).toEqual([
      "dev@example.com",
      "teammate@example.com",
    ]);
    expect([...result.config.allowedDomains]).toEqual([
      "example.com",
      "other.example",
    ]);
  });

  it("reports every missing or invalid required value", () => {
    const result = getAuthConfig({
      AUTH_URL: "not a url",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.missing).toEqual([
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "AUTH_SECRET",
      "DATABASE_URL",
      "AUTH_URL",
    ]);
  });

  it("parses allowlists defensively", () => {
    expect([...parseEmailAllowlist(" A@B.com, not-an-email ")]).toEqual([
      "a@b.com",
    ]);
    expect([...parseDomainAllowlist("example.com, @foo.io, bad")]).toEqual([
      "example.com",
      "foo.io",
    ]);
  });

  it("fails closed for malformed allowlists and auth URLs with paths", () => {
    const result = getAuthConfig({
      GOOGLE_CLIENT_ID: "client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "client-secret",
      AUTH_SECRET: SECRET,
      DATABASE_URL: "postgres://legacylens:legacylens@localhost:5432/legacylens",
      AUTH_URL: "https://example.com/app",
      AUTH_ALLOWED_EMAILS: "dev@example.com, not-an-email",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.missing).toEqual([
      "AUTH_URL",
      "AUTH_ALLOWED_EMAILS",
    ]);
  });
});

describe("Google authorization URL", () => {
  it("contains PKCE and offline-token-safe parameters", () => {
    const url = new URL(
      buildGoogleAuthorizationUrl(config(), {
        redirectUri: getRedirectUri("http://localhost:3000"),
        state: "state-value",
        codeChallenge: "challenge-value",
      }),
    );

    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("access_type")).toBe("online");
    expect(url.searchParams.get("prompt")).toBe("select_account");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
  });
});
