export interface AuthUser {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export interface Session {
  user: AuthUser;
  expiresAt: number;
}

export interface SessionPayload {
  v: 1;
  user: AuthUser;
  iat: number;
  exp: number;
}

export interface OAuthStatePayload {
  v: 1;
  nonce: string;
  verifier: string;
  next: string;
  redirectUri: string;
  iat: number;
}

export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
  configuredOrigin: string | null;
  allowedEmails: ReadonlySet<string>;
  allowedDomains: ReadonlySet<string>;
}

export type AuthConfigResult =
  | { ok: true; config: AuthConfig }
  | { ok: false; missing: string[]; message: string };

export type AuthErrorCode =
  | "configuration"
  | "access_denied"
  | "invalid_request"
  | "invalid_state"
  | "token_exchange"
  | "profile_fetch"
  | "profile_invalid"
  | "email_unverified"
  | "not_allowed"
  | "session_expired"
  | "auth_failed";
