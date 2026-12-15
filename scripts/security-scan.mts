/**
 * Security scan for the orchestrator's QA gate (`npm run security:scan`). Prints a short summary that goes into the PR body.
 * 1. `npm audit` on production dependencies: fails on a high or critical vulnerability.
 * 2. gitleaks on the git history when it is installed: fails on a finding. When it is missing the line says so (CI always runs it).
 */
import { spawnSync } from "node:child_process";

let failed = false;

const audit = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, shell: process.platform === "win32" });
try {
  const v = (JSON.parse(audit.stdout) as { metadata?: { vulnerabilities?: Record<string, number> } }).metadata?.vulnerabilities ?? {};
  const bad = (v.high ?? 0) + (v.critical ?? 0);
  console.log(`npm audit (production dependencies): critical ${v.critical ?? 0}, high ${v.high ?? 0}, moderate ${v.moderate ?? 0}, low ${v.low ?? 0}`);
  if (bad > 0) failed = true;
} catch {
  console.log("npm audit: no result (registry unreachable?), not counted as a pass");
  failed = true;
}

const probe = spawnSync("gitleaks", ["version"], { encoding: "utf8" });
if (probe.error || probe.status !== 0) {
  console.log("gitleaks: not installed on this machine, skipped (CI runs it on the full history)");
} else {
  const leaks = spawnSync("gitleaks", ["detect", "--redact", "--no-banner"], { encoding: "utf8" });
  console.log(leaks.status === 0 ? "gitleaks: no secrets found in the git history" : "gitleaks: possible secret found, see `gitleaks detect --redact`");
  if (leaks.status !== 0) failed = true;
}

process.exit(failed ? 1 : 0);
