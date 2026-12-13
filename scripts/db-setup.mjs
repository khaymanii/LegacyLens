import { readFile } from "node:fs/promises";

import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL?.trim();

if (!connectionString) {
  console.error(
    "DATABASE_URL is required. Add it to .env.local or export it in your environment.",
  );
  process.exit(1);
}

const schema = await readFile(
  new URL("../src/lib/db/schema.sql", import.meta.url),
  "utf8",
);

const ssl =
  process.env.DATABASE_SSL === "true"
    ? {
        rejectUnauthorized:
          process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
      }
    : undefined;

const pool = new Pool({
  connectionString,
  application_name: "legacylens-db-setup",
  connectionTimeoutMillis: 5_000,
  ...(ssl ? { ssl } : {}),
});

try {
  await pool.query(schema);
  console.log("LegacyLens database schema is ready.");
} finally {
  await pool.end();
}
