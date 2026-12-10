import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export interface GitHub {
  createIssue(i: { title: string; body: string; labels: string[] }): Promise<{ number: number; url: string }>;
  createPullRequest(p: { title: string; body: string; head: string; base: string }): Promise<{ number: number; url: string }>;
}

/** Talks to GitHub through the `gh` CLI. Needs `gh` logged in with access to the repository. */
export class GhCli implements GitHub {
  constructor(private readonly repo: string) {}

  private async api(path: string, fields: Record<string, string | string[]>) {
    const args = ["api", `repos/${this.repo}/${path}`, "-X", "POST"];
    for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) args.push("-f", Array.isArray(v) ? `${k}[]=${x}` : `${k}=${x}`);
    const { stdout } = await exec("gh", args);
    return JSON.parse(stdout) as { number: number; html_url: string };
  }

  async createIssue(i: { title: string; body: string; labels: string[] }) {
    const r = await this.api("issues", { title: i.title, body: i.body, labels: i.labels });
    return { number: r.number, url: r.html_url };
  }

  async createPullRequest(p: { title: string; body: string; head: string; base: string }) {
    const r = await this.api("pulls", { title: p.title, body: p.body, head: p.head, base: p.base });
    return { number: r.number, url: r.html_url };
  }
}
