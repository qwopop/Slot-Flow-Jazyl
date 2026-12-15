/**
 * Command line of the orchestrator.
 *
 *   npm run orchestrator -- run "add a CSV export for bookings"   start a run from the terminal
 *   npm run orchestrator -- bot                                     listen to the team's Telegram chat (text and voice)
 *   npm run orchestrator -- approve <run id>                        human approval of a finished run
 *   npm run orchestrator -- resume <run id>                         continue an interrupted run
 *   npm run orchestrator -- finops                                  dollars per shipped feature, from the persisted runs
 *   npm run orchestrator -- graph                                   Mermaid source of the execution graph
 *
 * Settings (environment): GITHUB_REPO (owner/name), ORCH_BOT_TOKEN, ORCH_ALLOWED_CHAT_IDS (comma separated),
 * ORCH_ALLOWED_USER_IDS (comma separated; needed only to obey a group chat), ORCH_PHONE_STATE (the bot's state file),
 * GEMINI_API_KEY or OPENAI_API_KEY for voice, ORCH_RUNS_DIR, ORCH_MAX_COST_USD, ORCH_MODEL, ORCH_SKIP_E2E (1 = skip the browser suite, shown as SKIPPED),
 * ORCH_DEV_DEPLOY_COMMAND (optional: deploys a run's branch and prints its https dev./preview. URL), ORCH_DEV_URL (the dev URL).
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { ClaudeCliAgent } from "./agents";
import { ShellChecks } from "./checks";
import { commandDeployDev, devUrlFromOutput } from "./deploy";
import { renderFinOps, summarize } from "./finops";
import { GitCli } from "./git";
import { GhCli } from "./github";
import { GRAPH, graphMermaid } from "./nodes";
import type { Deps } from "./nodes";
import { geminiTranscriber, handlePhoneUpdate, TelegramTransport, whisperTranscriber } from "./phone";
import { PhoneState } from "./phone-state";
import { approve, resumeRun, startRun } from "./run";
import { RunStore } from "./store";
import { DEFAULT_BUDGET } from "./types";

const root = resolve(__dirname, "..");
const store = new RunStore(process.env.ORCH_RUNS_DIR ?? resolve(root, "orchestrator/runs"));

function repoName() {
  if (process.env.GITHUB_REPO) return process.env.GITHUB_REPO;
  const url = execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8" }).trim();
  const m = url.match(/github\.com[/:]([^/]+\/[^/.]+)/);
  if (!m) throw new Error("set GITHUB_REPO=owner/name");
  return m[1];
}

function deps(): Deps {
  return {
    agent: new ClaudeCliAgent({ model: process.env.ORCH_MODEL }),
    github: new GhCli(repoName()),
    repo: repoName(),
    git: new GitCli(root),
    checks: new ShellChecks(),
    budget: { ...DEFAULT_BUDGET, maxCostUsd: Number(process.env.ORCH_MAX_COST_USD ?? DEFAULT_BUDGET.maxCostUsd) },
    skipE2e: process.env.ORCH_SKIP_E2E === "1",
    deployDev: process.env.ORCH_DEV_DEPLOY_COMMAND ? commandDeployDev(process.env.ORCH_DEV_DEPLOY_COMMAND, process.env.ORCH_DEV_URL) : undefined,
  };
}

const ids = (v: string | undefined) => new Set((v ?? "").split(",").map((x) => x.trim()).filter(Boolean));

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case "run": {
      const request = rest.join(" ").trim();
      if (!request) throw new Error('usage: run "what should change"');
      const s = await startRun({ request, source: "cli" }, deps(), { store, onStep: (_s, step) => void console.log(`[${step.node}] ${step.note ?? "ok"} (${step.ms} ms)`) });
      console.log(`\n${s.status}: ${s.message ?? ""}\nrun ${s.id}${s.pr ? `\nPR ${s.pr.url}` : ""}\ncost $${s.usage.costUsd.toFixed(2)}`);
      break;
    }
    case "resume": {
      const s = await resumeRun(rest[0], deps(), { store });
      console.log(`${s.status}: ${s.message ?? ""}`);
      break;
    }
    case "approve": {
      const s = await approve(rest[0], deps(), store);
      console.log(`${s.status}: ${s.message}`);
      break;
    }
    case "finops":
      console.log(renderFinOps(summarize(store.list())));
      break;
    case "graph":
      console.log("```mermaid\n" + graphMermaid(GRAPH) + "\n```");
      break;
    case "bot": {
      const token = process.env.ORCH_BOT_TOKEN;
      if (!token) throw new Error("set ORCH_BOT_TOKEN (a Telegram bot made for the team, not a customer bot)");
      const allowed = ids(process.env.ORCH_ALLOWED_CHAT_IDS);
      if (!allowed.size) throw new Error("set ORCH_ALLOWED_CHAT_IDS to the team chat id(s); the bot ignores everyone else");
      const allowedUsers = ids(process.env.ORCH_ALLOWED_USER_IDS);
      if ([...allowed, ...allowedUsers].some((x) => !/^-?\d+$/.test(x))) throw new Error("ORCH_ALLOWED_CHAT_IDS and ORCH_ALLOWED_USER_IDS must be numeric Telegram ids");
      const tg = new TelegramTransport(token);
      const d = deps();
      const state = new PhoneState(process.env.ORCH_PHONE_STATE ?? resolve(root, "orchestrator/.phone-state.json"));
      const devUrl = devUrlFromOutput(process.env.ORCH_DEV_URL ?? "") ?? undefined;
      const transcribe = process.env.GEMINI_API_KEY ? geminiTranscriber(process.env.GEMINI_API_KEY) : process.env.OPENAI_API_KEY ? whisperTranscriber(process.env.OPENAI_API_KEY) : async () => { throw new Error("voice needs GEMINI_API_KEY or OPENAI_API_KEY"); };
      console.log(`orchestrator bot listening for ${allowed.size} allowed chat(s), ${allowedUsers.size} allowed user(s) in groups`);
      for (;;) {
        try {
          for (const u of await tg.updates(state.offset())) {
            void handlePhoneUpdate(u, {
              allowedChats: allowed,
              allowedUsers,
              state,
              devUrl,
              send: (c, t) => tg.send(c, t),
              downloadVoice: (id) => tg.downloadVoice(id),
              transcribe,
              start: (input, onStep) => startRun(input, d, { store, onStep }),
              approve: (id) => approve(id, d, store),
            });
            state.setOffset(u.update_id); // saved: a restart does not ask Telegram for this update again
          }
        } catch (e) {
          console.error("poll error:", (e as Error).message);
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    }
    default:
      console.log("commands: run <request> | bot | approve <id> | resume <id> | finops | graph");
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
