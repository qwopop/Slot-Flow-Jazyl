import { ZodError } from "zod";
import { loadTestClientId } from "./load-test";
import { reportError } from "./logger";

/**
 * Address of the caller. Behind our own reverse proxy set TRUSTED_PROXY_HOPS to the number of proxies in front of the app:
 * the address is then read from the right of X-Forwarded-For, the part a client cannot forge (#21).
 * Unset keeps the original behaviour (first entry), which is only safe when the proxy overwrites the header.
 */
export function clientIp(req: Request): string {
  // Load-test mode only: each virtual user is its own "visitor" for per-IP limits (header ignored otherwise).
  const lt = loadTestClientId(req);
  if (lt) return lt;
  const xf = req.headers.get("x-forwarded-for");
  const hops = Number(process.env.TRUSTED_PROXY_HOPS || 0);
  if (xf && hops > 0) {
    const parts = xf.split(",").map((x) => x.trim()).filter(Boolean);
    return parts[Math.max(0, parts.length - hops)] || "127.0.0.1";
  }
  if (xf) return xf.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message || code);
  }
}

// Standard Response (not NextResponse): this module is shared with the worker, which must not pull in Next.js.
function jsonError(status: number, code: string, message?: string) {
  return Response.json({ error: code, message: message || code }, { status });
}

/** Wrap a route handler: maps HttpError/ZodError to JSON, reports everything else. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return jsonError(e.status, e.code, e.message);
      if (e instanceof ZodError) return jsonError(400, "invalid_input", e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
      await reportError(e, { where: "route" });
      return jsonError(500, "internal_error");
    }
  };
}
