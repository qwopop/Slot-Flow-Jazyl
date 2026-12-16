/** Shared types of the orchestrator. It is independent of the web app: it only needs git, gh and an agent CLI. */

export type Kind = "feature" | "bug" | "docs" | "spec" | "security" | "infra" | "test";
export type Role = "intake" | "pm" | "eng_review" | "repro" | "dev" | "redteam";

export interface Usage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}
export const NO_USAGE: Usage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };

export interface Budget {
  /** How many times QA may send work back to dev. */
  maxQaRetries: number;
  maxSteps: number;
  maxTokens: number;
  maxCostUsd: number;
  maxWallMs: number;
}
export const DEFAULT_BUDGET: Budget = { maxQaRetries: 3, maxSteps: 40, maxTokens: 400_000, maxCostUsd: 5, maxWallMs: 60 * 60_000 };

const positive = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return raw !== undefined && Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * The default budget with the two caps that people tune overridable from the environment (ORCH_MAX_COST_USD, ORCH_MAX_TOKENS).
 * The token cap counts cached context reads too (every `claude -p` call re-reads CLAUDE.md, skills and plugins), so on a machine with
 * a large context it is reached long before the dollar cap; raise it and let the dollar cap be the guard. A value that is not a
 * positive number is ignored, so a typo cannot switch a guard off.
 */
export function budgetFromEnv(env: Record<string, string | undefined> = process.env): Budget {
  return {
    ...DEFAULT_BUDGET,
    maxCostUsd: positive(env.ORCH_MAX_COST_USD, DEFAULT_BUDGET.maxCostUsd),
    maxTokens: positive(env.ORCH_MAX_TOKENS, DEFAULT_BUDGET.maxTokens),
  };
}

export interface RunInput {
  request: string;
  source: "cli" | "phone";
  chatId?: string;
}

type Status = "running" | "awaiting_approval" | "done" | "escalated" | "clarify" | "rejected" | "failed" | "budget_exceeded";

export interface QaCheck {
  name: string;
  command: string;
  ok: boolean;
  ms: number;
  tail: string;
  /** True when the check was deliberately not run (and says why in `tail`). A skipped check is never shown as passed. */
  skipped?: boolean;
}
export interface Finding {
  severity: "low" | "medium" | "high";
  text: string;
}
interface QaReport {
  ok: boolean;
  checks: QaCheck[];
  findings: Finding[];
}

export interface Step {
  node: string;
  startedAt: string;
  ms: number;
  next: string | null;
  note?: string;
  usage: Usage;
}

export interface RunState {
  id: string;
  input: RunInput;
  status: Status;
  node: string;
  kind?: Kind;
  title?: string;
  issue?: { number: number; url: string; labels: string[] };
  spec?: string;
  review?: { risks: string[] };
  branch?: string;
  worktree?: string;
  testFile?: string;
  /** SHA-256 of the reproducing test when it was written: dev must not weaken or delete it (#64). */
  testHash?: string;
  regression?: { testFile: string; failedBefore: boolean; greenAfter: boolean | null };
  pr?: { number: number; url: string };
  preview?: string | null;
  /** Why the dev deployment failed, when it was configured and did not produce a dev URL. */
  previewError?: string;
  qa?: QaReport;
  message?: string;
  attempts: Record<string, number>;
  usage: Usage;
  steps: Step[];
  createdAt: string;
  updatedAt: string;
}
