import { Pool, type PoolConfig } from "pg";

import { getDatabaseUrl } from "./config";

type GlobalWithPool = typeof globalThis & {
  __legacylensPgPool?: Pool;
};

const globalForDb = globalThis as GlobalWithPool;

export class DatabaseError extends Error {
  code: "configuration" | "unavailable";

  constructor(
    code: "configuration" | "unavailable",
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "DatabaseError";
    this.code = code;
  }
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function sslOptions(): PoolConfig["ssl"] {
  if (process.env.DATABASE_SSL !== "true") return undefined;

  return {
    rejectUnauthorized:
      process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
  };
}

export function getPool(): Pool {
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new DatabaseError(
      "configuration",
      "DATABASE_URL is missing or is not a PostgreSQL connection string.",
    );
  }

  if (!globalForDb.__legacylensPgPool) {
    const ssl = sslOptions();
    const pool = new Pool({
      connectionString,
      application_name: "legacylens",
      max: positiveInteger(process.env.DATABASE_POOL_MAX, 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 5_000,
      ...(ssl ? { ssl } : {}),
    });

    pool.on("error", (error) => {
      console.error(
        "[legacylens] unexpected postgres pool error",
        error instanceof Error ? error.message : error,
      );
    });

    globalForDb.__legacylensPgPool = pool;
  }

  return globalForDb.__legacylensPgPool;
}

/**
 * Verifies both connectivity and the presence of the two auth tables. Used by
 * the login screen so a missing migration is shown as a setup error instead
 * of turning into a confusing OAuth callback failure.
 */
export async function checkDatabase(): Promise<boolean> {
  try {
    await getPool().query(
      "SELECT (SELECT 1 FROM users LIMIT 0) AS users, (SELECT 1 FROM sessions LIMIT 0) AS sessions",
    );
    return true;
  } catch (error) {
    console.error(
      "[legacylens] database health check failed",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}
