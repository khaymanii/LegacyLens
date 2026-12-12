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
  createSessionToken,
  readSessionToken,
  SESSION_TTL_SECONDS,
} from "@/lib/auth/session-token";
import type { AuthConfig, AuthUser } from "@/lib/auth/types";
import { safeNextPath } from "@/lib/auth/url";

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

describe("session tokens", () => {
  it("round-trips a signed-in user", () => {
    const token = createSessionToken(USER, SECRET, 1_000);
    const session = readSessionToken(token, SECRET, 2_000);

    expect(session?.user).toEqual(USER);
    expect(session?.expiresAt).toBe(1_000 + SESSION_TTL_SECONDS * 1_000);
  });

  it("rejects expired, tampered, and wrong-secret tokens", () => {
    const token = createSessionToken(USER, SECRET, 1_000);
    const tampered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;

    expect(
      readSessionToken(token, SECRET, 1_000 + SESSION_TTL_SECONDS * 1_000 + 1),
    ).toBeNull();
    expect(readSessionToken(tampered, SECRET, 2_000)).toBeNull();
    expect(readSessionToken(token, `${SECRET}-wrong`, 2_000)).toBeNull();
    expect(readSessionToken("not-a-token", SECRET, 2_000)).toBeNull();
  });

  it("rejects tokens issued implausibly far in the future", () => {
    const token = createSessionToken(USER, SECRET, 10_000_000);
    expect(readSessionToken(token, SECRET, 0)).toBeNull();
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
