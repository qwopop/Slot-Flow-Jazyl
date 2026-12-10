import { execFile } from "node:child_process";
import type { Role, Usage } from "./types";

export interface AgentReply {
  text: string;
  usage: Usage;
}
export interface Agent {
  run(role: Role, prompt: string, opts?: { cwd?: string; maxBudgetUsd?: number }): Promise<AgentReply>;
}

/** Pulls the first JSON object out of a model answer (models like to wrap it in prose or a code fence). */
export function parseJson<T>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error(`no JSON object in agent answer: ${text.slice(0, 120)}`);
  return JSON.parse(text.slice(start, end + 1)) as T;
}

const ROLE_RULES: Record<Role, string> = {
  intake: "You are the intake and necessity validator of a small SaaS team. Decide if a request is worth building. Reject what is out of scope or low value, ask for clarification when it is ambiguous, otherwise approve. Answer with JSON only: {\"verdict\":\"approved|clarify|rejected\",\"reason\":\"...\",\"kind\":\"feature|bug|docs|spec|security|infra|test\",\"title\":\"short imperative title\",\"questions\":[\"...\"]}",
  pm: "You are the product manager. Write a short spec in Markdown: problem, scope, out of scope, acceptance criteria (each one testable), and which existing tests or new tests prove them. Answer with the Markdown only.",
  eng_review: "You are the reviewing architect. Check the spec against the existing architecture (read docs/specs/ARCHITECTURE.md and CLAUDE.md) for data flow, failure modes, security and contract changes. Answer with JSON only: {\"ok\":true|false,\"risks\":[\"...\"],\"required_changes\":[\"...\"]}",
  repro: "You are fixing a bug test-first. Write ONE failing test that reproduces the bug, in tests/. Do not change production code. Answer with JSON only: {\"testFile\":\"tests/...\"}",
  dev: "You are the developer. Implement the spec on the current branch following CLAUDE.md: tests first, update docs/specs/openapi.yaml and run npm run api:types for contract changes, add strings to en, kk and ru, forward-only migrations. Do not touch main, do not commit secrets. Answer with a one-paragraph summary of what you changed.",
  redteam: "You are an adversarial security reviewer. Read the diff and try to break it: tenant isolation (IDOR), broken auth, injection, XSS, races, rate-limit bypass, broken business invariants. Answer with JSON only: {\"findings\":[{\"severity\":\"low|medium|high\",\"text\":\"...\"}]}",
};

/**
 * Runs a headless coding agent (Claude Code, `claude -p`) in a directory. It works in the run's own git worktree, so it can
 * never touch the main checkout, and the CLI enforces a per-call dollar cap.
 */
export class ClaudeCliAgent implements Agent {
  constructor(private readonly opts: { model?: string; command?: string; permissionMode?: string } = {}) {}

  run(role: Role, prompt: string, o: { cwd?: string; maxBudgetUsd?: number } = {}): Promise<AgentReply> {
    const args = ["-p", prompt, "--output-format", "json", "--append-system-prompt", ROLE_RULES[role], "--permission-mode", this.opts.permissionMode ?? "acceptEdits"];
    if (this.opts.model) args.push("--model", this.opts.model);
    if (o.maxBudgetUsd) args.push("--max-budget-usd", String(o.maxBudgetUsd));
    return new Promise((resolve, reject) => {
      execFile(this.opts.command ?? "claude", args, { cwd: o.cwd, maxBuffer: 32 * 1024 * 1024, timeout: 25 * 60_000 }, (err, stdout) => {
        if (err && !stdout) return reject(err);
        try {
          const j = JSON.parse(stdout) as { result?: string; total_cost_usd?: number; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }; is_error?: boolean };
          if (j.is_error) return reject(new Error(`agent error: ${String(j.result).slice(0, 200)}`));
          const u = j.usage ?? {};
          resolve({
            text: j.result ?? "",
            usage: { tokensIn: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tokensOut: u.output_tokens ?? 0, costUsd: j.total_cost_usd ?? 0 },
          });
        } catch (e) {
          reject(new Error(`unreadable agent output: ${(e as Error).message}`));
        }
      });
    });
  }
}
