import { describe, expect, it } from "vitest";
import { buildPlan, DEFAULTS, PERSONAS, TIERS, toScenarios } from "../load-test/lib/plan.js";

describe("load plan (#54)", () => {
  it("knows the seven tiers of the brief", () => {
    expect(Object.keys(TIERS)).toEqual(["1K", "5K", "10K", "25K", "50K", "75K", "100K"]);
    expect(TIERS["100K"]).toBe(100000);
  });

  it("persona weights are 60/25/10/5", () => {
    expect(Object.values(PERSONAS).map((p) => p.weight)).toEqual([0.6, 0.25, 0.1, 0.05]);
  });

  it("applies Little's Law: concurrent users = arrival rate x session length, RPS = rate x requests", () => {
    const plan = buildPlan("10K", { browserShare: 0 });
    expect(plan.concurrent).toBe(500); // 10 000 users x 5% online at once
    for (const [name, p] of Object.entries(plan.personas)) {
      const persona = PERSONAS[name];
      expect(p.concurrent).toBeCloseTo(500 * persona.weight, 0);
      expect(p.sessionsPerSec * persona.sessionSec).toBeCloseTo(p.concurrent, 0);
      expect(p.rps).toBeCloseTo(p.sessionsPerSec * persona.requests, 0);
    }
    const sum = Object.values(plan.personas).reduce((s, p) => s + p.rps, 0);
    expect(plan.targetRps).toBeCloseTo(sum, 0);
  });

  it("scales linearly with the tier", () => {
    const a = buildPlan("1K");
    const b = buildPlan("100K");
    expect(b.targetRps / a.targetRps).toBeCloseTo(100, -1);
  });

  it("caps real Chromium users and keeps the total session rate unchanged", () => {
    const plan = buildPlan("100K", { browserShare: 0.5, maxBrowserVus: 40 });
    expect(plan.browserVus).toBe(40);
    const noBrowser = buildPlan("100K", { browserShare: 0 });
    const v = plan.personas.visitor;
    expect(v.protocol.ratePerSec + v.browser.ratePerSec).toBeCloseTo(noBrowser.personas.visitor.sessionsPerSec, 2);
    expect(plan.protocolVus).toBeLessThan(noBrowser.protocolVus);
  });

  it("honours custom persona weights and rejects ones that do not sum to 1", () => {
    const plan = buildPlan("5K", { weights: { visitor: 0.5, customer: 0.3, owner: 0.1, webhook: 0.1 } });
    expect(plan.personas.customer.weight).toBe(0.3);
    expect(() => buildPlan("5K", { weights: { visitor: 0.9, customer: 0.3, owner: 0.1, webhook: 0.1 } })).toThrow(/sum to 1/);
  });

  it("rejects an unknown tier", () => {
    expect(() => buildPlan("2K")).toThrow(/unknown tier/);
  });

  it("builds k6 scenarios: arrival-rate per persona and one browser scenario", () => {
    const sc = toScenarios(buildPlan("25K", { rampUpSec: 120, holdSec: 300 }));
    expect(Object.keys(sc).sort()).toEqual(["browser_visitor", "customer", "owner", "visitor", "webhook"]);
    expect(sc.customer.executor).toBe("ramping-arrival-rate");
    expect(sc.browser_visitor.executor).toBe("ramping-vus");
    expect((sc.owner.stages as { duration: string }[])[0].duration).toBe("120s");
    expect(toScenarios(buildPlan("25K", { browserShare: 0 })).browser_visitor).toBeUndefined();
  });

  it("uses the documented defaults", () => {
    expect(DEFAULTS.concurrency).toBe(0.05);
    expect(DEFAULTS.maxBrowserVus).toBe(50);
  });
});
