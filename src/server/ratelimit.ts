import { sql } from "./db";

/**
 * Fixed-window rate limiter stored in Postgres (works across instances).
 * Returns { ok, count, limit }.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / (windowSeconds * 1000)) * windowSeconds * 1000);
  const [row] = await sql`
    INSERT INTO rate_limits (key, window_start, count) VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
    RETURNING count`;
  return { ok: row.count <= limit, count: row.count as number, limit };
}

export async function cleanupRateLimits() {
  await sql`DELETE FROM rate_limits WHERE window_start < now() - interval '2 days'`;
}
