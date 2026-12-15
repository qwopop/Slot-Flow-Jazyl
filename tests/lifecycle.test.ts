import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { GET as liveGet } from "@/app/api/live/route";
import { GET as readyGet } from "@/app/api/ready/route";
import { GET as servingGet } from "@/app/api/serving/route";
import { checkReady, isServing, resetLifecycle, startDraining } from "@/server/lifecycle";
import { markLoop, startHealthServer } from "@/worker/health";

afterEach(resetLifecycle);

describe("web probes", () => {
  it("liveness answers 200 without touching dependencies", async () => {
    const res = await liveGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("readiness is 200 while the database answers", async () => {
    const res = await readyGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "ok", draining: false });
  });

  it("readiness turns 503 as soon as shutdown starts, so no new traffic is routed here", async () => {
    startDraining();
    const res = await readyGet();
    expect(res.status).toBe(503);
    expect((await res.json()).draining).toBe(true);
  });

  it("a database that does not answer in time makes the pod unready, not dead", async () => {
    const r = await checkReady(50, () => new Promise(() => {}));
    expect(r.ready).toBe(false);
    expect(r.database).toBe("down");
    expect((await liveGet()).status).toBe(200);
  });
});

describe("serving probe (the Service readiness check)", () => {
  it("stays 200 while the database is down, so a failover does not remove every replica", async () => {
    const r = await checkReady(50, () => new Promise(() => {}));
    expect(r.database).toBe("down");
    expect(isServing()).toBe(true);
    const res = await servingGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", draining: false });
  });

  it("turns 503 as soon as shutdown starts", async () => {
    startDraining();
    const res = await servingGet();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "draining", draining: true });
  });
});
describe("worker probe server", () => {
  async function serve(staleMs: number) {
    const server = startHealthServer(0, staleMs);
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { server, base };
  }

  it("reports live and ready while the loop turns", async () => {
    markLoop();
    const { server, base } = await serve(60_000);
    try {
      expect((await fetch(`${base}/live`)).status).toBe(200);
      const ready = await fetch(`${base}/ready`);
      expect(ready.status).toBe(200);
      expect(await ready.json()).toMatchObject({ loop: "ok", database: "ok" });
      expect((await fetch(`${base}/other`)).status).toBe(404);
    } finally {
      server.close();
    }
  });

  it("fails liveness when the loop is stuck, so Kubernetes restarts the worker", async () => {
    markLoop(Date.now() - 10 * 60_000);
    const { server, base } = await serve(60_000);
    try {
      expect((await fetch(`${base}/live`)).status).toBe(503);
      expect((await fetch(`${base}/ready`)).status).toBe(503);
    } finally {
      server.close();
      markLoop();
    }
  });
});
