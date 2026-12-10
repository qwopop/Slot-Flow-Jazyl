/**
 * Calls to third-party APIs: bounded retries with exponential backoff and full jitter, plus a per-host circuit
 * breaker that fails fast while a provider is down and probes it again after a cool-down.
 *
 * Only failure paths change: a call that succeeds on the first try behaves exactly as before.
 * Retries are limited to errors where repeating is safe (see `shouldRetryStatus`).
 */

export class CircuitOpenError extends Error {
  constructor(public readonly key: string) {
    super(`circuit_open: ${key}`);
  }
}

const clock = {
  now: () => Date.now(),
  sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  random: () => Math.random(),
};

/** Tests replace time and randomness so nothing waits and every outcome is deterministic. */
export function setResilienceClock(c: Partial<typeof clock> | null) {
  Object.assign(clock, { now: () => Date.now(), sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), random: () => Math.random() }, c ?? {});
}

// ---------- backoff ----------

/** Full jitter: a random delay between 0 and min(max, base * 2^attempt). */
export function backoffMs(attempt: number, baseMs: number, maxMs: number, random = clock.random): number {
  return Math.floor(random() * Math.min(maxMs, baseMs * 2 ** attempt));
}

// ---------- circuit breaker ----------

type State = "closed" | "open" | "half_open";

export class CircuitBreaker {
  private state: State = "closed";
  private failures = 0;
  private openedAt = 0;
  private probing = false;

  constructor(
    public readonly key: string,
    private readonly failureThreshold = 5,
    private readonly resetMs = 30_000,
  ) {}

  get status(): State {
    return this.state;
  }

  /** Throws CircuitOpenError instead of calling `fn` while the provider is considered down. */
  async run<T>(fn: () => Promise<T>, isFailure: (e: unknown) => boolean = () => true): Promise<T> {
    if (this.state === "open") {
      if (clock.now() - this.openedAt < this.resetMs) throw new CircuitOpenError(this.key);
      this.state = "half_open";
      this.probing = false;
    }
    if (this.state === "half_open") {
      if (this.probing) throw new CircuitOpenError(this.key); // one probe at a time
      this.probing = true;
    }
    try {
      const out = await fn();
      this.state = "closed";
      this.failures = 0;
      this.probing = false;
      return out;
    } catch (e) {
      if (isFailure(e)) this.recordFailure();
      else {
        this.state = "closed";
        this.failures = 0;
      }
      this.probing = false;
      throw e;
    }
  }

  recordFailure() {
    this.failures++;
    if (this.state === "half_open" || this.failures >= this.failureThreshold) {
      this.state = "open";
      this.openedAt = clock.now();
    }
  }
}

const breakers = new Map<string, CircuitBreaker>();

export function breakerFor(key: string) {
  let b = breakers.get(key);
  if (!b) breakers.set(key, (b = new CircuitBreaker(key)));
  return b;
}

export function resetBreakers() {
  breakers.clear();
}

// ---------- fetch with retries ----------

/** Statuses that mean "the provider is struggling, try again". 501 and other 4xx are answers, not outages. */
const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);
/** Statuses where the provider certainly did not process the request, so even a non-idempotent call may be repeated. */
const NOT_PROCESSED = new Set([429, 503]);

export interface ResilientOptions {
  /** Per-attempt timeout. Each attempt gets a fresh timer. */
  timeoutMs?: number;
  /** Extra attempts after the first one. */
  retries?: number;
  baseMs?: number;
  maxMs?: number;
  /** Safe to repeat after an ambiguous failure (timeout, 500)? Defaults to true for GET, HEAD, PUT, DELETE. */
  idempotent?: boolean;
  /** Breaker key, default is the host name. */
  key?: string;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

function retryAfterMs(res: Response, capMs: number): number | null {
  const v = res.headers.get("retry-after");
  if (!v) return null;
  const secs = Number(v);
  if (Number.isFinite(secs)) return Math.min(capMs, Math.max(0, secs * 1000));
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.min(capMs, Math.max(0, at - clock.now()));
}

export async function resilientFetch(doFetch: FetchFn, url: string, init: RequestInit = {}, opts: ResilientOptions = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const idempotent = opts.idempotent ?? ["GET", "HEAD", "PUT", "DELETE"].includes(method);
  const retries = opts.retries ?? Number(process.env.EXTERNAL_API_RETRIES ?? 2);
  const baseMs = opts.baseMs ?? Number(process.env.EXTERNAL_API_BACKOFF_MS ?? 300);
  const maxMs = opts.maxMs ?? 5_000;
  const breaker = breakerFor(opts.key ?? new URL(url).host);

  const attemptOnce = async () => {
    const res = await doFetch(url, { ...init, ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}) });
    if (TRANSIENT.has(res.status)) throw new TransientHttp(res);
    return res;
  };

  for (let attempt = 0; ; attempt++) {
    try {
      // A provider answering 5xx counts against the breaker (429 only means "slow down", not "down"); the last response is still handed back to the caller.
      return await breaker.run(attemptOnce, (err) => !(err instanceof TransientHttp && err.res.status === 429));
    } catch (e) {
      if (e instanceof CircuitOpenError) throw e;
      if (e instanceof TransientHttp) {
        const retryable = attempt < retries && (idempotent || NOT_PROCESSED.has(e.res.status)) && TRANSIENT.has(e.res.status);
        if (!retryable) return e.res; // same response the caller would have received without this layer
        await clock.sleep(retryAfterMs(e.res, maxMs) ?? backoffMs(attempt, baseMs, maxMs));
        continue;
      }
      // Network error or timeout: nothing says whether the provider processed the request.
      if (attempt < retries && idempotent) {
        await clock.sleep(backoffMs(attempt, baseMs, maxMs));
        continue;
      }
      throw e;
    }
  }
}

class TransientHttp extends Error {
  constructor(public readonly res: Response) {
    super(`http_${res.status}`);
  }
}
