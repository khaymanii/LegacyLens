import { randomUUID } from "node:crypto";

import { cookies } from "next/headers";

import { DatabaseError, getPool } from "@/lib/db/pool";
import { upsertGoogleUser } from "@/lib/db/users";

import {
  generateSessionToken,
  hashSessionToken,
  isValidSessionToken,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from "./session-cookie";
import type { AuthUser, Session } from "./types";

interface SessionRow {
  expires_at: Date;
  google_sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export async function createSession(
  userId: string,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const pool = getPool();
  const token = generateSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  try {
    await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
  } catch (error) {
    // Cleanup is best-effort; the insert below is the operation that matters.
    console.error(
      "[legacylens] expired session cleanup failed",
      error instanceof Error ? error.message : error,
    );
  }

  await pool.query(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [randomUUID(), userId, hashSessionToken(token), expiresAt],
  );

  return { token, expiresAt };
}

/**
 * Persists the Google identity, then creates the server-side session row. Any
 * driver-level failure is normalized to DatabaseError so the OAuth callback can
 * show a database-specific error instead of a generic auth failure.
 */
export async function createSessionForUser(
  user: AuthUser,
): Promise<{ token: string; expiresAt: Date }> {
  try {
    const storedUser = await upsertGoogleUser(user);
    return await createSession(storedUser.id);
  } catch (error) {
    if (error instanceof DatabaseError) throw error;
    console.error(
      "[legacylens] authentication database operation failed",
      error instanceof Error ? error.message : error,
    );
    throw new DatabaseError(
      "unavailable",
      "The authentication database operation failed.",
      { cause: error },
    );
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || !isValidSessionToken(token)) return null;

  try {
    const result = await getPool().query<SessionRow>(
      `SELECT s.expires_at, u.google_sub, u.email, u.name, u.picture
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()
       LIMIT 1`,
      [hashSessionToken(token)],
    );
    const row = result.rows[0];
    if (!row) return null;

    return {
      user: {
        sub: row.google_sub,
        email: row.email,
        name: row.name,
        picture: row.picture,
      },
      expiresAt: row.expires_at.getTime(),
    };
  } catch (error) {
    console.error(
      "[legacylens] session lookup failed",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

export async function deleteSession(
  token: string | null | undefined,
): Promise<void> {
  if (!token || !isValidSessionToken(token)) return;

  try {
    await getPool().query("DELETE FROM sessions WHERE token_hash = $1", [
      hashSessionToken(token),
    ]);
  } catch (error) {
    // The browser cookie is still cleared by the caller, so the user is signed
    // out locally even if the database is temporarily unavailable.
    console.error(
      "[legacylens] session deletion failed",
      error instanceof Error ? error.message : error,
    );
  }
}
