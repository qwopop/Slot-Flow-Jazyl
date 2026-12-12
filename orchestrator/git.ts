import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const exec = promisify(execFile);

export interface Git {
  /** Creates an isolated checkout of origin/main on a new branch and returns its directory. */
  createWorktree(runId: string, branch: string): Promise<string>;
  commitAll(cwd: string, message: string): Promise<boolean>;
  push(cwd: string, branch: string): Promise<void>;
  diff(cwd: string): Promise<string>;
  /** The `docs/specs/` part of the diff against origin/main (the spec the PM wrote plus any contract change), capped. */
  specDiff(cwd: string): Promise<string>;
  /** Copies up to `max` Playwright screenshots from `test-results/` into `docs/evidence/issue-<n>/` and returns their repo paths. */
  attachScreenshots(cwd: string, issue: number, max?: number): Promise<string[]>;
  /** SHA-256 of a file inside the worktree, or null when it does not exist. */
  fileHash(cwd: string, relativePath: string): Promise<string | null>;
}

const SPEC_DIFF_MAX = 6000;

function findPngs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? findPngs(join(dir, e.name)) : e.name.endsWith(".png") ? [join(dir, e.name)] : []));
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

  async specDiff(cwd: string) {
    await this.git(cwd, "add", "-A");
    return (await this.git(cwd, "diff", "--cached", "origin/main", "--", "docs/specs")).slice(0, SPEC_DIFF_MAX);
  }

  async attachScreenshots(cwd: string, issue: number, max = 6) {
    const found = findPngs(join(cwd, "test-results")).filter((f) => statSync(f).size <= 400_000).sort().slice(0, max);
    const dest = `docs/evidence/issue-${issue}`;
    if (found.length) mkdirSync(join(cwd, dest), { recursive: true });
    return found.map((f, i) => {
      const name = `${String(i + 1).padStart(2, "0")}-${basename(dirname(f)).replace(/[^A-Za-z0-9]+/g, "-").slice(0, 60)}.png`;
      copyFileSync(f, join(cwd, dest, name));
      return `${dest}/${name}`;
    });
  }

  async fileHash(cwd: string, relativePath: string) {
    const file = join(cwd, relativePath);
    return existsSync(file) ? createHash("sha256").update(readFileSync(file)).digest("hex") : null;
  }
}
