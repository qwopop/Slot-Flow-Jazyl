import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CircuitBreaker, CircuitOpenError, backoffMs, breakerFor, resetBreakers, resilientFetch, setResilienceClock } from "@/server/resilience";

let now = 0;
let slept: number[] = [];
beforeEach(() => {
  now = 1_000_000;
  slept = [];
  resetBreakers();
  setResilienceClock({ now: () => now, sleep: async (ms) => void slept.push(ms), random: () => 0.5 });
});
afterEach(() => setResilienceClock(null));

const res = (status: number, headers: Record<string, string> = {}) => new Response(status === 204 ? null : "x", { status, headers });
function scripted(...answers: (Response | Error)[]) {
  const calls: { url: string; method: string }[] = [];
  let i = 0;
  const fn = async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    const a = answers[Math.min(i++, answers.length - 1)];
    if (a instanceof Error) throw a;
    return a.clone();
  };
  return { fn, calls };
}

describe("backoff", () => {
  it("grows exponentially, is capped, and is jittered between 0 and the ceiling", () => {
    expect(backoffMs(0, 300, 5000, () => 1)).toBe(300);
    expect(backoffMs(3, 300, 5000, () => 1)).toBe(2400);
    expect(backoffMs(10, 300, 5000, () => 1)).toBe(5000);
    expect(backoffMs(2, 300, 5000, () => 0)).toBe(0);
    expect(backoffMs(2, 300, 5000, () => 0.5)).toBe(600);
  });
});

describe("resilientFetch retries", () => {
  it("a successful call is made exactly once and returned untouched", async () => {
    const f = scripted(res(200));
    const r = await resilientFetch(f.fn, "https://api.example.com/a");
    expect(r.status).toBe(200);
    expect(f.calls).toHaveLength(1);
    expect(slept).toEqual([]);
  });

  it("repeats a GET after a 503 and after a network error, then succeeds", async () => {
    const f = scripted(res(503), new Error("fetch failed"), res(200));
    const r = await resilientFetch(f.fn, "https://api.example.com/a", {}, { baseMs: 300 });
    expect(r.status).toBe(200);
    expect(f.calls).toHaveLength(3);
    expect(slept).toEqual([150, 300]); // jitter 0.5 * (300, 600)
  });

  it("gives up after the retry budget and hands back the provider's last answer", async () => {
    const f = scripted(res(502));
    const r = await resilientFetch(f.fn, "https://api.example.com/a");
    expect(r.status).toBe(502);
    expect(f.calls).toHaveLength(3); // 1 + 2 retries
  });

  it("does not repeat a 4xx answer", async () => {
    const f = scripted(res(404));
    expect((await resilientFetch(f.fn, "https://api.example.com/a")).status).toBe(404);
    expect(f.calls).toHaveLength(1);
  });

  it("never repeats a POST after an ambiguous failure (it could be processed twice)", async () => {
    const boom = scripted(new Error("timeout"));
    await expect(resilientFetch(boom.fn, "https://api.example.com/send", { method: "POST" })).rejects.toThrow("timeout");
    expect(boom.calls).toHaveLength(1);
    const five = scripted(res(500), res(200));
    expect((await resilientFetch(five.fn, "https://api.example.com/send", { method: "POST" })).status).toBe(500);
    expect(five.calls).toHaveLength(1);
  });

  it("repeats a POST only when the provider says it did not process it (429, 503)", async () => {
    const f = scripted(res(429), res(503), res(200));
    expect((await resilientFetch(f.fn, "https://api.example.com/send", { method: "POST" })).status).toBe(200);
    expect(f.calls).toHaveLength(3);
  });

  it("a POST marked idempotent (keyed by id) is repeated like a GET", async () => {
    const f = scripted(new Error("reset"), res(200));
    expect((await resilientFetch(f.fn, "https://api.example.com/upsert", { method: "POST" }, { idempotent: true })).status).toBe(200);
    expect(f.calls).toHaveLength(2);
  });

  it("waits as long as Retry-After says, capped", async () => {
    const f = scripted(res(429, { "retry-after": "2" }), res(429, { "retry-after": "999" }), res(200));
    await resilientFetch(f.fn, "https://api.example.com/a", {}, { baseMs: 300 });
    expect(slept).toEqual([2000, 5000]);
  });

  it("gives every attempt its own timeout signal", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    let n = 0;
    const fn = async (_u: string, init?: RequestInit) => {
      signals.push(init?.signal);
      return n++ === 0 ? res(503) : res(200);
    };
    await resilientFetch(fn, "https://api.example.com/a", {}, { timeoutMs: 1000 });
    expect(signals).toHaveLength(2);
    expect(signals[0]).toBeTruthy();
    expect(signals[0]).not.toBe(signals[1]);
  });
});

describe("circuit breaker", () => {
  it("opens after 5 consecutive failures, fails fast, probes after the cool-down, and closes on success", async () => {
    const b = new CircuitBreaker("svc", 5, 30_000);
    const fail = () => b.run(async () => Promise.reject(new Error("down")));
    for (let i = 0; i < 5; i++) await expect(fail()).rejects.toThrow("down");
    expect(b.status).toBe("open");

    let called = 0;
    await expect(b.run(async () => void called++)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(called).toBe(0); // the provider is not called while open

    now += 30_001;
    await expect(fail()).rejects.toThrow("down"); // the probe fails: open again
    expect(b.status).toBe("open");
    await expect(b.run(async () => void called++)).rejects.toBeInstanceOf(CircuitOpenError);

    now += 30_001;
    await b.run(async () => void called++); // the probe succeeds
    expect(called).toBe(1);
    expect(b.status).toBe("closed");
  });

  it("lets only one probe through while half-open", async () => {
    const b = new CircuitBreaker("svc", 1, 1000);
    await expect(b.run(() => Promise.reject(new Error("down")))).rejects.toThrow();
    now += 1001;
    let release!: () => void;
    const first = b.run(() => new Promise<void>((r) => (release = r)));
    await expect(b.run(async () => undefined)).rejects.toBeInstanceOf(CircuitOpenError);
    release();
    await first;
    expect(b.status).toBe("closed");
  });

  it("a provider that keeps failing is cut off per host, other hosts are unaffected", async () => {
    const down = scripted(res(503));
    await resilientFetch(down.fn, "https://down.example.com/x"); // 3 failures: still closed
    expect(breakerFor("down.example.com").status).toBe("closed");
    await expect(resilientFetch(down.fn, "https://down.example.com/x")).rejects.toBeInstanceOf(CircuitOpenError); // failures 4 and 5 open it mid-retry
    expect(breakerFor("down.example.com").status).toBe("open");
    const before = down.calls.length;
    expect(before).toBe(5);
    await expect(resilientFetch(down.fn, "https://down.example.com/x")).rejects.toBeInstanceOf(CircuitOpenError);
    expect(down.calls.length).toBe(before); // no request was made
    const ok = scripted(res(200));
    expect((await resilientFetch(ok.fn, "https://fine.example.com/x")).status).toBe(200);
  });

  it("429 means slow down, not down: it never opens the breaker", async () => {
    const f = scripted(res(429));
    for (let i = 0; i < 4; i++) await resilientFetch(f.fn, "https://busy.example.com/x");
    expect(breakerFor("busy.example.com").status).toBe("closed");
  });
});
