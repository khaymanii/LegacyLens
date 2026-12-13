import { randomUUID } from "node:crypto";

import type { AuthUser } from "@/lib/auth/types";

import { getPool, DatabaseError } from "./pool";

export interface StoredUser extends AuthUser {
  id: string;
}

interface UserRow {
  id: string;
  google_sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export async function upsertGoogleUser(user: AuthUser): Promise<StoredUser> {
  const result = await getPool().query<UserRow>(
    `INSERT INTO users (id, google_sub, email, name, picture)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (google_sub) DO UPDATE SET
       email = EXCLUDED.email,
       name = EXCLUDED.name,
       picture = EXCLUDED.picture,
       updated_at = now(),
       last_login_at = now()
     RETURNING id, google_sub, email, name, picture`,
    [randomUUID(), user.sub, user.email, user.name, user.picture],
  );

  const row = result.rows[0];
  if (!row) {
    throw new DatabaseError(
      "unavailable",
      "The user record could not be created or updated.",
    );
  }

  return {
    id: row.id,
    sub: row.google_sub,
    email: row.email,
    name: row.name,
    picture: row.picture,
  };
}
