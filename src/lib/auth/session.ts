import { cookies } from "next/headers";

import { getSessionSecret } from "./config";
import { readSessionToken, SESSION_COOKIE } from "./session-token";
import type { Session } from "./types";

export async function getSession(): Promise<Session | null> {
  const secret = getSessionSecret();
  if (!secret) return null;

  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  return readSessionToken(token, secret);
}
