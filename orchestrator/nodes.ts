import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Agent } from "./agents";
import { parseJson } from "./agents";
import type { Checks } from "./checks";
import { E2E_CHECK, QA_COMMANDS, SECURITY_CHECK } from "./checks";
import type { GraphDef, NodeResult } from "./graph";
import type { Git } from "./git";
import { branchName } from "./git";
import type { GitHub } from "./github";
import type { Budget, Finding, Kind, QaCheck, RunState } from "./types";
import { NO_USAGE } from "./types";

export interface Deps {
  agent: Agent;
  github: GitHub;
  git: Git;
  checks: Checks;
  budget: Budget;
  /** Optional: deploy the branch to a dev environment and return its URL. Not configured means no preview is claimed. */
  deployDev?: (state: RunState) => Promise<string | null>;
  /** Optional: promote an approved run to production. Without it, approval only records the decision and the PR is merged by a human. */
  promoteProd?: (state: RunState) => Promise<void>;
  /** Skip the browser end-to-end suite (`ORCH_SKIP_E2E=1`, for a machine without a browser). The skip is recorded and shown as "SKIPPED". */
  skipE2e?: boolean;
  /** `owner/name`, used to link evidence screenshots committed on the run's branch. */
  repo?: string;
}

const TEST_FILE_RE = /^tests\/[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*\.test\.ts$/;
const BROKEN_TEST_RE = /SyntaxError|Cannot find module|Failed to resolve import|ReferenceError|Transform failed|No test files found/i;

const KINDS: Kind[] = ["feature", "bug", "docs", "spec", "security", "infra", "test"];

const bump = (s: RunState, key: string) => (s.attempts[key] = (s.attempts[key] ?? 0) + 1);
const stop = (s: RunState, status: RunState["status"], message: string): NodeResult => {
  s.status = status;
  s.message = message;
  return { next: null, note: message };
};
const escalate = (s: RunState, why: string) => stop(s, "escalated", `Escalated to a human: ${why}`);

// ---------- 1. intake & necessity validator ----------
async function intake(s: RunState, d: Deps): Promise<NodeResult> {
  const text = s.input.request.trim();
  // Free pre-check: do not spend tokens on an empty or one-word request.
  if (text.length < 12 || text.split(/\s+/).length < 3) return stop(s, "clarify", "That is too short to act on. What should change, for whom, and how will we know it works?");

  const r = await d.agent.run("intake", `Request from the team:\n"""${text}"""\nProduct: SlotFlow, an AI sales assistant for messengers. Scope and rules are in docs/specs/PRD.md and CLAUDE.md.`);
  const v = parseJson<{ verdict: string; reason?: string; kind?: string; title?: string; questions?: string[] }>(r.text);
  if (v.verdict === "rejected") return { ...stop(s, "rejected", `Not worth building: ${v.reason ?? "out of scope"}`), usage: r.usage };
  if (v.verdict !== "approved") return { ...stop(s, "clarify", ["I need a bit more before I spend any effort:", ...(v.questions ?? [v.reason ?? "what exactly should change?"]).map((q) => `- ${q}`)].join("\n")), usage: r.usage };

  s.kind = KINDS.includes(v.kind as Kind) ? (v.kind as Kind) : "feature";
  s.title = (v.title ?? text).slice(0, 90);
  // Every run is anchored to a labeled GitHub issue; nothing is built without one.
  const labels = [...new Set([s.kind, "ai-agent", ...(s.input.source === "phone" ? ["phone-triggered"] : [])])];
  const issue = await d.github.createIssue({
    title: s.title,
    body: `Requested ${s.input.source === "phone" ? "from a phone message" : "from the command line"}:\n\n> ${text.replace(/\n/g, "\n> ")}\n\nAccepted by the intake agent: ${v.reason ?? "worth building"}.\nOrchestrator run: \`${s.id}\`.`,
    labels,
  });
  s.issue = { ...issue, labels };
  return { next: "pm", note: `issue #${issue.number} [${labels.join(", ")}]`, usage: r.usage };
}

// ---------- 2. PM & spec ----------
async function pm(s: RunState, d: Deps): Promise<NodeResult> {
  bump(s, "pm");
  const feedback = s.review?.risks.length ? `\nThe architect raised these risks, address them:\n${s.review.risks.map((x) => `- ${x}`).join("\n")}` : "";
  const r = await d.agent.run("pm", `Issue #${s.issue!.number}: ${s.title}\nKind: ${s.kind}\nRequest: ${s.input.request}${feedback}`);
  s.spec = r.text;
  return { next: "eng_review", usage: r.usage };
}

// ---------- 3. architect / eng review ----------
async function engReview(s: RunState, d: Deps): Promise<NodeResult> {
  const r = await d.agent.run("eng_review", `Spec for issue #${s.issue!.number}:\n\n${s.spec}`);
  const v = parseJson<{ ok: boolean; risks?: string[]; required_changes?: string[] }>(r.text);
  s.review = { risks: [...(v.risks ?? []), ...(v.required_changes ?? [])] };
  if (!v.ok) {
    if ((s.attempts.pm ?? 0) >= 2) return { ...escalate(s, "the architect still rejects the spec after two rewrites"), usage: r.usage };
    return { next: "pm", note: "spec sent back to PM", usage: r.usage };
  }
  return { next: s.kind === "bug" ? "repro" : "dev", usage: r.usage };
}

async function ensureWorktree(s: RunState, d: Deps) {
  if (s.worktree) return s.worktree;
  s.branch = branchName(s.issue!.number, s.title ?? "change");
  s.worktree = await d.git.createWorktree(s.id, s.branch);
  const specFile = join(s.worktree, "docs", "specs", "features", `issue-${s.issue!.number}.md`);
  mkdirSync(dirname(specFile), { recursive: true });
  writeFileSync(specFile, `# ${s.title}\n\nIssue #${s.issue!.number}\n\n${s.spec}\n`);
  return s.worktree;
}

// ---------- 4a. bugs: the reproducing test must fail first ----------
async function repro(s: RunState, d: Deps): Promise<NodeResult> {
  const cwd = await ensureWorktree(s, d);
  if (bump(s, "repro") > 2) return escalate(s, "could not produce a test that reproduces the bug");
  const r = await d.agent.run("repro", `Bug, issue #${s.issue!.number}: ${s.title}\n\n${s.spec}`, { cwd, maxBudgetUsd: 1 });
  const { testFile } = parseJson<{ testFile: string }>(r.text);
  // The path ends up in a shell command: only a plain test file under tests/ is accepted, whatever the agent answered.
  if (!TEST_FILE_RE.test(testFile)) return { next: "repro", note: `"${String(testFile).slice(0, 60)}" is not a test file under tests/; asking again`, usage: r.usage };
  s.testFile = testFile;
  const hash = await d.git.fileHash(cwd, testFile);
  if (!hash) return { next: "repro", note: `${testFile} does not exist; asking again`, usage: r.usage };
  const run = await d.checks.run("reproducing test", `npx vitest run ${JSON.stringify(testFile)}`, cwd);
  if (run.ok) return { next: "repro", note: `${testFile} passes, so it does not reproduce the bug; asking again`, usage: r.usage };
  // A test that cannot even load is not a reproduction: it must fail on an assertion about the bug.
  if (BROKEN_TEST_RE.test(run.tail)) return { next: "repro", note: `${testFile} fails to load instead of failing on the bug; asking again`, usage: r.usage };
  s.testHash = hash;
  s.regression = { testFile, failedBefore: true, greenAfter: null };
  return { next: "dev", note: `${testFile} fails as it should`, usage: r.usage };
}

// ---------- 4. dev (isolated branch) ----------
async function dev(s: RunState, d: Deps): Promise<NodeResult> {
  const cwd = await ensureWorktree(s, d);
  const attempt = bump(s, "dev");
  const failures = s.qa && !s.qa.ok ? `\nThe last QA run failed, fix exactly this:\n${[...s.qa.checks.filter((c) => !c.ok).map((c) => `${c.name}:\n${c.tail}`), ...s.qa.findings.filter((f) => f.severity === "high").map((f) => `security: ${f.text}`)].join("\n\n")}` : "";
  const bugRule = s.kind === "bug" && s.testFile ? `\nThe failing test ${s.testFile} must pass; do not weaken or delete it.` : "";
  const r = await d.agent.run("dev", `Implement issue #${s.issue!.number}: ${s.title}\n\nSpec: docs/specs/features/issue-${s.issue!.number}.md${bugRule}${failures}\n(attempt ${attempt})`, { cwd, maxBudgetUsd: Math.max(0.5, d.budget.maxCostUsd / 2) });
  return { next: "qa", note: r.text.slice(0, 200), usage: r.usage };
}

// ---------- 5. QA & security ----------
async function qa(s: RunState, d: Deps): Promise<NodeResult> {
  const cwd = s.worktree!;
  const checks = [];
  // Bug-to-regression (#64): the test written first must still exist unchanged and must now pass, before anything else runs.
  if (s.kind === "bug" && s.testFile && s.regression) {
    const regression = await regressionCheck(s, d, cwd);
    checks.push(regression);
    s.regression.greenAfter = regression.ok;
  }
  for (const c of checks.every((x) => x.ok) ? QA_COMMANDS : []) {
    if (c.name === E2E_CHECK && d.skipE2e) {
      checks.push({ name: c.name, command: c.command, ok: true, ms: 0, skipped: true, tail: "skipped: ORCH_SKIP_E2E=1 (no browser on this machine). CI still runs the browser suite." });
      continue;
    }
    const result = await d.checks.run(c.name, c.command, cwd);
    checks.push(result);
    if (!result.ok) break; // cheap checks first: no point running the slow ones on broken code
  }
  const ok = checks.every((c) => c.ok);
  s.qa = { ok, checks, findings: [] };
  if (ok) return { next: "redteam", note: `${checks.length} checks passed` };
  if ((s.attempts.dev ?? 0) > d.budget.maxQaRetries) return escalate(s, `QA still fails after ${d.budget.maxQaRetries} attempts: ${checks.filter((c) => !c.ok).map((c) => c.name).join(", ")}`);
  return { next: "dev", note: `QA failed: ${checks.filter((c) => !c.ok).map((c) => c.name).join(", ")}` };
}

async function regressionCheck(s: RunState, d: Deps, cwd: string): Promise<QaCheck> {
  const file = s.testFile!;
  const command = `npx vitest run ${JSON.stringify(file)}`;
  const now = await d.git.fileHash(cwd, file);
  if (now !== s.testHash) {
    const tail = now ? `${file} was changed after it was written. The reproducing test must stay exactly as it was.` : `${file} was deleted. The reproducing test must stay.`;
    return { name: "regression test unchanged", command, ok: false, ms: 0, tail };
  }
  return d.checks.run("regression test (now green)", command, cwd);
}

// ---------- 5b. red-team: the adversarial reviewer, a node of its own (#65) ----------
const PROBES = [
  "IDOR and tenant isolation: can project A read or change project B's data through any id, token or path in this diff?",
  "Broken authentication or authorization: a route reachable without the admin token, a token compared without a constant-time check, a secret in a log or a URL.",
  "Injection: SQL built from strings, shell commands from input, HTML or markdown rendered without escaping, header or log injection.",
  "Races: read-then-write without a lock or a unique constraint (double booking, double charge, duplicate job), missing idempotency on webhooks.",
  "Rate-limit bypass: a new public endpoint without a limit, a limit keyed on a spoofable header, a cheap way to burn the AI quota.",
  "Business invariants: working hours, slot capacity, quota, one-bot-per-token rules from docs/specs/ARCHITECTURE.md.",
];

async function redteam(s: RunState, d: Deps): Promise<NodeResult> {
  const cwd = s.worktree!;
  // The deterministic suite first (cheap, no tokens), then the agent reads the diff.
  const suite = await d.checks.run("red-team suite", "npx vitest run tests/redteam.test.ts", cwd);
  let findings: Finding[] = [];
  let usage = NO_USAGE;
  if (suite.ok) {
    const diff = (await d.git.diff(cwd)).slice(0, 60_000);
    const r = await d.agent.run("redteam", `Diff of issue #${s.issue!.number} (${s.title}):\n\n${diff}\n\nProbe each of these against the diff, with a concrete attack for every finding:\n${PROBES.map((p, i) => `${i + 1}. ${p}`).join("\n")}`, { cwd, maxBudgetUsd: 1 });
    findings = parseJson<{ findings?: Finding[] }>(r.text).findings ?? [];
    usage = r.usage;
  }
  const high = findings.filter((f) => f.severity === "high");
  const ok = suite.ok && high.length === 0;
  s.qa = { ok, checks: [...(s.qa?.checks.filter((c) => c.name !== "red-team suite") ?? []), suite], findings };
  if (ok) return { next: "deploy_dev", note: `red-team: ${findings.length} low/medium findings`, usage };
  if ((s.attempts.dev ?? 0) > d.budget.maxQaRetries) return { ...escalate(s, `red-team still blocks after ${d.budget.maxQaRetries} attempts: ${[...(suite.ok ? [] : ["red-team suite"]), ...high.map((f) => f.text.slice(0, 60))].join("; ")}`), usage };
  return { next: "dev", note: `red-team blocked: ${suite.ok ? `${high.length} high finding(s)` : "red-team suite failed"}`, usage };
}

// ---------- 6. branch, preview and PR with evidence ----------
function evidence(s: RunState, extra: { specDiff: string; screenshots: string[]; repo?: string }): string {
  const rows = (s.qa?.checks ?? []).map((c) => `| ${c.name} | ${c.skipped ? "SKIPPED" : c.ok ? "passed" : "FAILED"} | ${(c.ms / 1000).toFixed(1)} s |`).join("\n");
  const findings = (s.qa?.findings ?? []).map((f) => `- **${f.severity}**: ${f.text}`).join("\n") || "- none";
  const security = s.qa?.checks.find((c) => c.name === SECURITY_CHECK);
  const e2e = s.qa?.checks.find((c) => c.name === E2E_CHECK);
  const raw = (path: string) => `https://github.com/${extra.repo}/blob/${s.branch}/${path}?raw=true`;
  const shots = extra.screenshots.length && extra.repo ? extra.screenshots.map((p) => `![${p.split("/").pop()}](${raw(p)})`).join("\n") : extra.screenshots.map((p) => `- \`${p}\``).join("\n");
  return [
    `Closes #${s.issue!.number}`,
    "",
    "## Spec",
    `docs/specs/features/issue-${s.issue!.number}.md`,
    "",
    extra.specDiff.trim() ? `<details><summary>Spec diff (docs/specs)</summary>\n\n\`\`\`diff\n${extra.specDiff.trim()}\n\`\`\`\n\n</details>` : "No change under docs/specs.",
    "",
    "## Automated proof",
    "| Check | Result | Time |",
    "|---|---|---|",
    rows,
    "",
    ...(s.kind === "bug" && s.regression
      ? ["## Bug regression proof", `\`${s.regression.testFile}\` failed before the fix (so it reproduces the bug), was not changed by the fix, and ${s.regression.greenAfter ? "passes after it" : "DOES NOT pass"}.`, ""]
      : []),
    "## Security scan",
    security ? `${security.skipped ? "SKIPPED" : security.ok ? "passed" : "FAILED"}:\n\n\`\`\`\n${security.tail.trim()}\n\`\`\`` : "Not run.",
    "",
    "## Browser end-to-end evidence",
    e2e?.skipped ? "SKIPPED on this machine; CI runs the browser suite." : extra.screenshots.length ? `${extra.screenshots.length} screenshot(s) from the passing run (failures keep a Playwright trace under test-results/):\n\n${shots}` : "No screenshots were produced.",
    "",
    "## Adversarial review (red-team agent)",
    findings,
    "",
    "## Agent run",
    `Run \`${s.id}\`, ${s.steps.length} steps, ${s.usage.tokensIn + s.usage.tokensOut} tokens, **$${s.usage.costUsd.toFixed(2)}**.`,
    s.preview ? `\nPreview: ${s.preview}` : s.previewError ? `\nPreview: FAILED (${s.previewError}).` : "\nPreview: no dev environment is configured.",
    "",
    "---",
    "_Opened by the orchestrator. A human approves and merges._",
  ].join("\n");
}

async function deployDev(s: RunState, d: Deps): Promise<NodeResult> {
  const cwd = s.worktree!;
  const e2eRan = s.qa?.checks.some((c) => c.name === E2E_CHECK && !c.skipped) ?? false;
  const screenshots = e2eRan ? await d.git.attachScreenshots(cwd, s.issue!.number) : []; // only claim evidence a real browser run produced
  const specDiff = await d.git.specDiff(cwd);
  await d.git.commitAll(cwd, `${s.title}\n\nCloses #${s.issue!.number}`);
  await d.git.push(cwd, s.branch!); // only ever the run's own ai/* branch
  try {
    s.preview = d.deployDev ? await d.deployDev(s) : null;
  } catch (e) {
    s.preview = null; // a failed deploy is reported, never claimed; the PR still goes to a human
    s.previewError = (e as Error).message.slice(0, 300);
  }
  const pr = await d.github.createPullRequest({ title: s.title!, body: evidence(s, { specDiff, screenshots, repo: d.repo }), head: s.branch!, base: "main" });
  s.pr = pr;
  return { next: "promote", note: `PR #${pr.number}` };
}

// ---------- 7. human approval gate ----------
async function promote(s: RunState): Promise<NodeResult> {
  s.status = "awaiting_approval";
  s.message = "Waiting for a human to approve.";
  return { next: null, note: "awaiting approval" };
}

/** The human approval. Only this moves a run to production; the orchestrator never merges by itself. */
export async function approveRun(s: RunState, d: Pick<Deps, "promoteProd">): Promise<RunState> {
  if (s.status !== "awaiting_approval") throw new Error(`run ${s.id} is ${s.status}, not awaiting approval`);
  if (d.promoteProd) await d.promoteProd(s);
  s.status = "done";
  s.message = d.promoteProd ? "Approved and promoted." : "Approved. Merge the pull request to ship it.";
  return s;
}

export const GRAPH: GraphDef<Deps> = {
  start: "intake",
  nodes: { intake, pm, eng_review: engReview, repro, dev, qa, redteam, deploy_dev: deployDev, promote },
  edges: {
    intake: ["pm"],
    pm: ["eng_review"],
    eng_review: ["pm", "dev", "repro"],
    repro: ["repro", "dev"],
    dev: ["qa"],
    qa: ["dev", "redteam"],
    redteam: ["dev", "deploy_dev"],
    deploy_dev: ["promote"],
    promote: [],
  },
};

/** Mermaid source of the graph, generated from the definition so the diagram cannot drift from the code. */
export function graphMermaid(g: GraphDef<Deps> = GRAPH): string {
  const lines = ["flowchart LR"];
  for (const [from, tos] of Object.entries(g.edges)) for (const to of tos) lines.push(`  ${from} --> ${to}`);
  lines.push("  intake -. clarify / rejected .-> stop1[stop: ask or push back]", "  qa -. retries used up .-> stop2[escalate to human]", "  redteam -. retries used up .-> stop2", "  promote -. approval .-> stop3[human merges]");
  return lines.join("\n");
}
