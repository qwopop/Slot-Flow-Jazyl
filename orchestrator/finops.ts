import type { RunState } from "./types";

export interface FinOps {
  runs: number;
  shipped: number;
  totalUsd: number;
  usdPerFeature: number | null;
  tokens: number;
  retries: number;
  failureRate: number | null;
  rows: { id: string; title: string; status: string; issue: string; pr: string; usd: number; tokens: number; retries: number; minutes: number }[];
}

/** A run counts as shipped once it produced a pull request. Everything else still costs money and is in the total. */
export function summarize(runs: RunState[]): FinOps {
  const shipped = runs.filter((r) => r.pr);
  const totalUsd = runs.reduce((n, r) => n + r.usage.costUsd, 0);
  const failed = runs.filter((r) => ["escalated", "failed", "budget_exceeded"].includes(r.status)).length;
  return {
    runs: runs.length,
    shipped: shipped.length,
    totalUsd,
    usdPerFeature: shipped.length ? totalUsd / shipped.length : null,
    tokens: runs.reduce((n, r) => n + r.usage.tokensIn + r.usage.tokensOut, 0),
    retries: runs.reduce((n, r) => n + Math.max(0, (r.attempts.dev ?? 0) - 1), 0),
    failureRate: runs.length ? failed / runs.length : null,
    rows: runs.map((r) => ({
      id: r.id,
      title: r.title ?? r.input.request.slice(0, 50),
      status: r.status,
      issue: r.issue ? `#${r.issue.number}` : "-",
      pr: r.pr ? `#${r.pr.number}` : "-",
      usd: r.usage.costUsd,
      tokens: r.usage.tokensIn + r.usage.tokensOut,
      retries: Math.max(0, (r.attempts.dev ?? 0) - 1),
      minutes: r.steps.reduce((n, s) => n + s.ms, 0) / 60000,
    })),
  };
}

export function renderFinOps(f: FinOps): string {
  const money = (n: number | null) => (n === null ? "n/a (no run has produced a pull request yet)" : `$${n.toFixed(2)}`);
  return [
    "# Agent FinOps",
    "",
    "Generated from the orchestrator's persisted runs by `npm run orchestrator -- finops`. Nothing here is estimated.",
    "",
    `- Runs: **${f.runs}**, shipped (produced a PR): **${f.shipped}**`,
    `- Total agent spend: **$${f.totalUsd.toFixed(2)}**, tokens: ${f.tokens.toLocaleString("en-US")}`,
    `- **Average dollars per shipped feature: ${money(f.usdPerFeature)}**`,
    `- QA retry loops (dev attempts beyond the first): ${f.retries}`,
    `- Runs that escalated, failed or hit a budget: ${f.failureRate === null ? "n/a" : `${(f.failureRate * 100).toFixed(0)} %`}`,
    "",
    "| Run | Issue | Status | PR | Tokens | Retries | Minutes | Cost |",
    "|---|---|---|---|---|---|---|---|",
    ...f.rows.map((r) => `| ${r.id} | ${r.issue} | ${r.status} | ${r.pr} | ${r.tokens} | ${r.retries} | ${r.minutes.toFixed(1)} | $${r.usd.toFixed(2)} |`),
    "",
  ].join("\n");
}
