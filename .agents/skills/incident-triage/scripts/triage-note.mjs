#!/usr/bin/env node
// Prints a Markdown triage worksheet for one SlotFlow alert: the rule from slotflow-rules.yaml and the steps of its
// runbook section from docs/infra/RUNBOOKS.md, with empty fields for the evidence. Reads repo files only, no telemetry.
// Usage: node triage-note.mjs <AlertName> [--mode live|drill] [--env slotflow-prod] [--started <ISO time>] [--root <dir>]
//        node triage-note.mjs --check [--root <dir>]   (every alert's runbook link resolves to a section)
// Exit 0 = ok, 1 = unknown alert or a broken runbook link, 2 = bad usage.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : undefined);
const here = dirname(fileURLToPath(import.meta.url));
const root = opt("--root") ?? join(here, "../../../..");
const RULES = "infra/k8s/platform/observability/slotflow-rules.yaml";
const RUNBOOKS = "docs/infra/RUNBOOKS.md";
for (const f of [RULES, RUNBOOKS]) {
  if (!existsSync(join(root, f))) {
    console.error(`not found: ${f} under ${root}`);
    process.exit(2);
  }
}

/** Alert rules: name, expr, for, severity, summary, runbook anchor. The file's own layout, one key per line. */
function alerts() {
  const text = readFileSync(join(root, RULES), "utf8");
  return text.split(/^\s*- alert: /m).slice(1).map((block) => {
    const field = (re) => block.match(re)?.[1]?.trim() ?? "";
    return {
      name: block.split("\n")[0].trim(),
      expr: field(/^\s*expr: (.+)$/m),
      for: field(/^\s*for: (.+)$/m),
      severity: field(/severity: (\w+)/),
      summary: field(/summary: "(.*)"/),
      anchor: field(/runbook: "[^"#]*#([^"]+)"/),
    };
  });
}

/** Runbook sections keyed by their GitHub anchor (lowercase, punctuation dropped, spaces to dashes). */
function sections() {
  const text = readFileSync(join(root, RUNBOOKS), "utf8");
  const out = new Map();
  for (const part of text.split(/^### /m).slice(1)) {
    const [title, ...body] = part.split("\n");
    const anchor = title.trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-");
    out.set(anchor, { title: title.trim(), body: body.join("\n").split(/^## /m)[0].trim() });
  }
  return out;
}

const all = alerts();
const runbook = sections();

if (args.includes("--check")) {
  const broken = all.filter((a) => !runbook.has(a.anchor));
  for (const a of all) console.log(`${runbook.has(a.anchor) ? "ok     " : "BROKEN "} ${a.name} -> ${RUNBOOKS}#${a.anchor}`);
  process.exit(broken.length ? 1 : 0);
}

const name = args.find((a, i) => !a.startsWith("--") && !["--mode", "--env", "--started", "--root"].includes(args[i - 1]));
const mode = opt("--mode") ?? "live";
if (!name || !["live", "drill"].includes(mode)) {
  console.error("usage: node triage-note.mjs <AlertName> [--mode live|drill] [--env <namespace>] [--started <ISO time>]");
  process.exit(2);
}
const alert = all.find((a) => a.name.toLowerCase() === name.toLowerCase());
if (!alert) {
  console.error(`unknown alert "${name}". Known alerts in ${RULES}:\n${all.map((a) => `  ${a.name}`).join("\n")}`);
  process.exit(1);
}
const section = runbook.get(alert.anchor);
const steps = section
  ? section.body.replace(/^(\d+)\. /gm, "- [ ] $1. ")
  : `No runbook section "${alert.anchor}" in ${RUNBOOKS}: write one as an action item.`;
const ns = opt("--env") ?? "slotflow-prod";
const started = opt("--started") ?? "unknown";
const cell = (s) => s.replaceAll("|", "\\|");
const banner = mode === "drill" ? "TABLETOP DRILL: no live telemetry was read; nothing below is a production observation" : "LIVE INCIDENT";

console.log(`# ${banner}

## Alert

| Field | Value |
|---|---|
| Alert | \`${alert.name}\` (${alert.severity}) |
| Fires when | \`${cell(alert.expr)}\` for ${alert.for} |
| Summary | ${cell(alert.summary)} |
| Environment | \`${ns}\` |
| Started (UTC) | ${started} |
| Coordinator | |

## Impact

- Who is affected (one tenant or all, which channels): unknown
- Since when, and is it still happening: unknown
- Customer messages waiting or lost: unknown

## Runbook: ${section?.title ?? alert.anchor} (${RUNBOOKS}#${alert.anchor})

Commands assume \`NS=${ns}\`.

${steps}

## Evidence

| What | Value |
|---|---|
| Failing request's \`trace_id\` (Tempo) | |
| Matching log lines (Loki) | |
| Last deploy (\`helm -n ${ns} history slotflow\`) | |
| Last migration | |
| AI On-Call Responder packet (\`docs/infra/oncall-responder.md\`) | |

## Diagnosis

- Confirmed:
- Suspected, not yet confirmed:
- Ruled out:

## Action (needs the operator's go-ahead on prod)

- Next step:
- Rollback possible (\`docs/infra/RUNBOOKS.md#roll-back-a-release\`):

## Close-out

- Time to detect / time to recover:
- Postmortem needed (page severity, or a game-day finding): ${alert.severity === "page" ? "yes" : "decide"}
- Follow-up issues:`);
