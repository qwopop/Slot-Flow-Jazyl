import { sql } from "./db";

/**
 * Process lifecycle shared by the web server and the worker (Kubernetes probes, graceful shutdown).
 * Liveness never touches dependencies: a slow database must not get healthy pods restarted.
 * Readiness says whether this process should receive work right now.
 */
let draining = false;

/** Called on SIGTERM / SIGINT: from now on readiness fails so the load balancer stops sending traffic. */
export function startDraining() {
  draining = true;
}


/**
 * Serving = this process should receive traffic: it is not shutting down. Deliberately ignores the database, so a database
 * failover does not remove every replica from the Service at once (pages that need no database keep working, the rest fail
 * on their own).
 */
export function isServing(): boolean {
  return !draining;
}

/** Test helper: back to the initial state. */
export function resetLifecycle() {
  draining = false;
}

export interface Readiness {
  ready: boolean;
  draining: boolean;
  database: "ok" | "down";
}

const pingDatabase = async () => {
  await sql`SELECT 1`;
};

/** Ready = not shutting down and the database answers `SELECT 1` within `timeoutMs`. */
export async function checkReady(timeoutMs = 2000, ping: () => Promise<unknown> = pingDatabase): Promise<Readiness> {
  if (draining) return { ready: false, draining: true, database: "ok" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("database ping timed out")), timeoutMs);
    });
    await Promise.race([ping(), timeout]);
    return { ready: true, draining: false, database: "ok" };
  } catch {
    return { ready: false, draining: false, database: "down" };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
