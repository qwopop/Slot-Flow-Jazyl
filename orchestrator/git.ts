import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const exec = promisify(execFile);

export interface Git {
  /** Creates an isolated checkout of origin/main on a new branch and returns its directory. */
  createWorktree(runId: string, branch: string): Promise<string>;
  commitAll(cwd: string, message: string): Promise<boolean>;
  push(cwd: string, branch: string): Promise<void>;
  diff(cwd: string): Promise<string>;
  /** SHA-256 of a file inside the worktree, or null when it does not exist. */
  fileHash(cwd: string, relativePath: string): Promise<string | null>;
}

const BRANCH_RE = /^ai\/[a-z0-9][a-z0-9._/-]{2,80}$/;

/** The only branches the orchestrator may create or push. `main` and everything else is refused, whatever a prompt says. */
export function assertAgentBranch(branch: string) {
  if (!BRANCH_RE.test(branch) || /(^|\/)(main|master)$/.test(branch)) throw new Error(`refusing to use branch "${branch}": agents only work on ai/* branches`);
}

export function branchName(issue: number, title: string) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "change";
  return `ai/${issue}-${slug}`;
}

export class GitCli implements Git {
  constructor(private readonly repoRoot: string) {}

  private async git(cwd: string, ...args: string[]) {
    const { stdout } = await exec("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  }

  async createWorktree(runId: string, branch: string) {
    assertAgentBranch(branch);
    await this.git(this.repoRoot, "fetch", "origin", "main");
    const dir = join(this.repoRoot, ".worktrees", runId);
    await this.git(this.repoRoot, "worktree", "add", "-b", branch, dir, "origin/main");
    // Share the installed dependencies so QA can run without a second npm install.
    const modules = join(this.repoRoot, "node_modules");
    if (existsSync(modules)) symlinkSync(modules, join(dir, "node_modules"), "dir");
    return dir;
  }

  async commitAll(cwd: string, message: string) {
    await this.git(cwd, "add", "-A");
    const status = await this.git(cwd, "status", "--porcelain");
    if (!status.trim()) return false;
    await this.git(cwd, "commit", "-m", message);
    return true;
  }

  async push(cwd: string, branch: string) {
    assertAgentBranch(branch);
    await this.git(cwd, "push", "-u", "origin", `${branch}:${branch}`);
  }

  async diff(cwd: string) {
    await this.git(cwd, "add", "-A");
    return this.git(cwd, "diff", "--cached", "origin/main");
  }

  async fileHash(cwd: string, relativePath: string) {
    const file = join(cwd, relativePath);
    return existsSync(file) ? createHash("sha256").update(readFileSync(file)).digest("hex") : null;
  }
}
