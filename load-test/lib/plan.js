// Load plan: turns a user tier into per-persona arrival rates and VU counts with Little's Law (#54).
// Plain ES module with no dependencies, so k6 scripts, the Node launcher and the unit tests all import the same math.
//
// Little's Law:  L = lambda * W
//   L       concurrent users (= VUs while they are in a session)
//   lambda  session arrival rate (sessions per second)
//   W       mean session duration in seconds (requests plus think time)
// Target RPS = lambda * requestsPerSession, summed over the personas.
//
// A tier is the number of distinct users active in the peak window. Only `concurrency` of them are online at the same
// instant (default 5%), which is the L we have to hold.

export const TIERS = { "1K": 1000, "5K": 5000, "10K": 10000, "25K": 25000, "50K": 50000, "75K": 75000, "100K": 100000 };

/** Share of users per persona (sums to 1) and what a session of that persona costs. */
export const PERSONAS = {
  visitor: { weight: 0.6, sessionSec: 60, requests: 4, browser: true, label: "landing, niche pages, widget open" },
  customer: { weight: 0.25, sessionSec: 180, requests: 12, browser: false, label: "chats with a bot, books a slot" },
  owner: { weight: 0.1, sessionSec: 240, requests: 15, browser: false, label: "dashboard search and filters" },
  webhook: { weight: 0.05, sessionSec: 30, requests: 3, browser: false, label: "Telegram webhooks, CRM sync" },
};

export const DEFAULTS = {
  concurrency: 0.05, // share of the tier online at the same instant
  rampUpSec: 300,
  holdSec: 600,
  browserShare: 0.1, // share of visitor sessions that run in real Chromium
  maxBrowserVus: 50, // one Chromium costs about 0.5 CPU and 400 MB: cap it, protocol VUs carry the rest
  headroom: 1.5, // maxVUs = L * headroom, so slow responses do not starve the arrival rate
  weights: null, // override persona weights, e.g. { visitor: 0.5, customer: 0.3, owner: 0.1, webhook: 0.1 }
};

export function parseTier(tier) {
  const key = String(tier).toUpperCase();
  if (!(key in TIERS)) throw new Error(`unknown tier "${tier}"; use one of ${Object.keys(TIERS).join(", ")}`);
  return { key, users: TIERS[key] };
}

function personaWeights(override) {
  const w = {};
  for (const [name, p] of Object.entries(PERSONAS)) w[name] = override?.[name] ?? p.weight;
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 1) > 1e-6) throw new Error(`persona weights must sum to 1, got ${sum}`);
  return w;
}

/**
 * @param {string} tier one of 1K, 5K, 10K, 25K, 50K, 75K, 100K
 * @param {Partial<typeof DEFAULTS>} [opts]
 */
export function buildPlan(tier, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const { key, users } = parseTier(tier);
  const weights = personaWeights(o.weights);
  const concurrent = Math.max(1, Math.round(users * o.concurrency));
  const personas = {};
  let rps = 0;
  let protocolVus = 0;
  let browserVus = 0;
  for (const [name, p] of Object.entries(PERSONAS)) {
    const l = concurrent * weights[name]; // concurrent users of this persona
    const lambda = l / p.sessionSec; // sessions per second
    const personaRps = lambda * p.requests;
    let browserL = 0;
    if (p.browser) browserL = Math.min(l * o.browserShare, o.maxBrowserVus);
    const protoL = l - browserL;
    // browser visitors replace protocol ones one-to-one, so total sessions per second stays the same
    const protoLambda = protoL / p.sessionSec;
    const browserLambda = browserL / p.sessionSec;
    personas[name] = {
      weight: weights[name],
      concurrent: round(l),
      sessionsPerSec: round(lambda, 3),
      rps: round(personaRps, 1),
      protocol: { ratePerSec: round(protoLambda, 3), preAllocatedVus: Math.ceil(protoL), maxVus: Math.ceil(protoL * o.headroom) },
      browser: { ratePerSec: round(browserLambda, 3), vus: Math.ceil(browserL) },
    };
    rps += personaRps;
    protocolVus += Math.ceil(protoL * o.headroom);
    browserVus += Math.ceil(browserL);
  }
  return { tier: key, users, concurrent, rampUpSec: o.rampUpSec, holdSec: o.holdSec, targetRps: round(rps, 1), protocolVus, browserVus, personas };
}

function round(n, digits = 0) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** The k6 scenarios for a plan: a ramping arrival rate per persona, plus a browser scenario for visitors. */
export function toScenarios(plan) {
  const scenarios = {};
  const stages = (rate) => [
    { target: Math.max(1, Math.round(rate * 60)), duration: `${plan.rampUpSec}s` }, // k6 rates are per minute
    { target: Math.max(1, Math.round(rate * 60)), duration: `${plan.holdSec}s` },
    { target: 0, duration: "30s" },
  ];
  for (const [name, p] of Object.entries(plan.personas)) {
    if (p.protocol.ratePerSec > 0) {
      scenarios[name] = {
        executor: "ramping-arrival-rate",
        exec: name,
        startRate: 1,
        timeUnit: "1m",
        preAllocatedVUs: p.protocol.preAllocatedVus,
        maxVUs: p.protocol.maxVus,
        stages: stages(p.protocol.ratePerSec),
        tags: { persona: name },
      };
    }
  }
  if (plan.personas.visitor.browser.vus > 0) {
    scenarios.browser_visitor = {
      executor: "ramping-vus",
      exec: "browserVisitor",
      options: { browser: { type: "chromium" } },
      stages: [
        { target: plan.personas.visitor.browser.vus, duration: `${plan.rampUpSec}s` },
        { target: plan.personas.visitor.browser.vus, duration: `${plan.holdSec}s` },
        { target: 0, duration: "30s" },
      ],
      tags: { persona: "browser_visitor" },
    };
  }
  return scenarios;
}
