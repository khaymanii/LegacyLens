export function getDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = env.DATABASE_URL?.trim();
  if (!raw) return null;

  try {
    const url = new URL(raw);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
      return null;
    }
    if (!url.hostname) return null;
    return raw;
  } catch {
    return null;
  }
}

export function isDatabaseConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return getDatabaseUrl(env) !== null;
}
