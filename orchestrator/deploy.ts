import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RunState } from "./types";

const exec = promisify(execFile);

/**
 * The URL a dev deployment may report: https only, and a host that names a dev or preview environment
 * (`dev.slotflow.kz`, `preview.x.kz`, `api.dev.x.kz`). Anything else, a production host above all, is not claimed.
 * Returns the origin of the last qualifying URL in the text, or null.
 */
export function devUrlFromOutput(text: string): string | null {
  let found: string | null = null;
  for (const raw of text.match(/https:\/\/[^\s"'<>)]+/g) ?? []) {
    try {
      const u = new URL(raw);
      const h = u.hostname.toLowerCase();
      if (h.startsWith("dev.") || h.startsWith("preview.") || h.includes(".dev.") || h.includes(".preview.")) found = u.origin;
    } catch {
      // not a URL after all
    }
  }
  return found;
}

type Runner = (command: string, opts: { cwd: string; env: NodeJS.ProcessEnv }) => Promise<string>;

const shell: Runner = async (command, opts) => (await exec("sh", ["-c", command], { ...opts, timeout: 20 * 60_000, maxBuffer: 4 * 1024 * 1024 })).stdout;

/**
 * A `deployDev` hook from an operator's command (ORCH_DEV_DEPLOY_COMMAND). It runs in the run's worktree with
 * ORCH_BRANCH, ORCH_ISSUE and ORCH_RUN_ID set, and must print the dev URL, or ORCH_DEV_URL names it.
 * A failure or a missing dev URL throws: the run then reports the preview as failed and claims no URL.
 * The command comes from the server's environment, never from a phone message.
 */
export function commandDeployDev(command: string, fallbackUrl = "", run: Runner = shell) {
  return async (s: RunState): Promise<string> => {
    let out: string;
    try {
      out = await run(command, { cwd: s.worktree ?? process.cwd(), env: { ...process.env, ORCH_BRANCH: s.branch ?? "", ORCH_ISSUE: String(s.issue?.number ?? ""), ORCH_RUN_ID: s.id } });
    } catch (e) {
      const code = (e as { code?: unknown }).code;
      throw new Error(`the dev deploy command failed${code !== undefined ? ` (exit ${String(code)})` : ""}`);
    }
    const url = devUrlFromOutput(out) ?? devUrlFromOutput(fallbackUrl);
    if (!url) throw new Error("the dev deploy finished without a https dev. or preview. URL");
    return url;
  };
}
