import { exec } from "node:child_process";
import type { QaCheck } from "./types";

export interface Checks {
  /** Runs one shell command in `cwd` and reports whether it passed. */
  run(name: string, command: string, cwd: string): Promise<QaCheck>;
}

/** Name of the browser end-to-end check (it can be skipped on machines without a browser, see `Deps.skipE2e`). */
export const E2E_CHECK = "browser e2e";

/** Name of the security scan check; its summary goes into the PR body. */
export const SECURITY_CHECK = "security scan";

/** The same gate CI runs. Order matters: cheap checks first so a failing run stops early. */
export const QA_COMMANDS: { name: string; command: string }[] = [
  { name: "typecheck", command: "npm run typecheck" },
  { name: "lint", command: "npm run lint" },
  { name: "dead code", command: "npm run knip" },
  { name: "api contract", command: "npm run api:check" },
  { name: "i18n", command: "npm run i18n:check" },
  { name: SECURITY_CHECK, command: "npm run security:scan" },
  { name: "tests", command: "npm test" },
  // Slowest and last: prepares the e2e database, builds the app and drives a real browser through the main user journeys.
  { name: E2E_CHECK, command: "npm run e2e:gate" },
];

export class ShellChecks implements Checks {
  run(name: string, command: string, cwd: string): Promise<QaCheck> {
    const t0 = Date.now();
    return new Promise((resolve) => {
      exec(command, { cwd, timeout: 20 * 60_000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
        const out = `${stdout}${stderr}`.trim();
        resolve({ name, command, ok: !err, ms: Date.now() - t0, tail: out.split("\n").slice(-25).join("\n").slice(-3000) });
      });
    });
  }
}
