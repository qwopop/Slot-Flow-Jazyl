import { createServer, type Server, type ServerResponse } from "node:http";
import { checkReady } from "@/server/lifecycle";

/**
 * Tiny HTTP server for the worker's Kubernetes probes (the worker has no other HTTP surface).
 * GET /live  -> 200 while the main loop keeps turning (a stuck loop gets the pod restarted)
 * GET /ready -> 200 when the loop is alive, the database answers and the worker is not shutting down
 */
let lastLoop = Date.now();

/** Called by the main loop on every iteration. */
export function markLoop(now = Date.now()) {
  lastLoop = now;
}

function send(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

export function startHealthServer(port: number, staleMs: number): Server {
  const server = createServer(async (req, res) => {
    const alive = Date.now() - lastLoop < staleMs;
    if (req.method !== "GET") return send(res, 405, { error: "method_not_allowed" });
    if (req.url === "/live") return send(res, alive ? 200 : 503, { status: alive ? "ok" : "stalled" });
    if (req.url === "/ready") {
      const r = await checkReady();
      const ok = alive && r.ready;
      return send(res, ok ? 200 : 503, { status: ok ? "ok" : "unavailable", loop: alive ? "ok" : "stalled", database: r.database, draining: r.draining });
    }
    send(res, 404, { error: "not_found" });
  });
  server.listen(port);
  return server;
}
