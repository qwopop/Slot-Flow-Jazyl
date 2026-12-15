---
name: incident-triage
description: Use when a SlotFlow alert fires (SlotflowDown, error budget burn, latency, queue backlog, worker stalled, jobs failing, database down or disk filling, pod crash looping), when someone reports the bot is not answering or the dashboard is down, or to run a tabletop drill or a game-day scenario from the runbooks.
---

# Incident triage

Build the diagnosis from evidence before changing anything. Keep impact, evidence, unknowns and the next action visible in one note, and never put tokens, customer messages or phone numbers in it.

## Workflow

1. **Open a worksheet** for the alert from the repository root:

   ```bash
   node .agents/skills/incident-triage/scripts/triage-note.mjs SlotflowQueueBacklog --env slotflow-prod --mode live > triage.md
   ```

   It copies the alert's expression, duration, severity and summary from `infra/k8s/platform/observability/slotflow-rules.yaml` and the steps of its section in `docs/infra/RUNBOOKS.md`, so the note and the runbook cannot disagree. `--mode drill` marks a tabletop drill; an unknown alert name lists the known ones. `--check` verifies that every alert's runbook link points at an existing section.
2. **Mark the mode.** `LIVE INCIDENT` or `TABLETOP DRILL` on the first line. A drill never reports invented traces, logs or user impact: unknowns stay unknown.
3. **Impact first.** Which environment, which customers (one tenant or all), since when. Grafana "SlotFlow / Overview" and `/api/health` (worker heartbeat, queue backlog).
4. **Correlate.** A failing request's `trace_id` in Tempo, the same id in Loki (`docs/infra/logging.md`), and the first failure time against `helm -n $NS history slotflow` and the last migration.
5. **Ask the AI On-Call Responder's packet** if it was attached to the page (`docs/infra/oncall-responder.md`): treat it as a lead, confirm it against the evidence.
6. **Act only with the operator's go-ahead**: rollback, scale, restart, failover or secret rotation are the runbook's procedures and need a human decision on prod.
7. **Close out.** Time to detect, time to recover, what fixed it. A page-severity incident or a game-day finding gets a blameless postmortem in `docs/infra/` and an issue per action item.

## Limits

The script only assembles the worksheet from the repo's own files; it reads no live telemetry. Its runbook steps are as good as `RUNBOOKS.md`: when a step was wrong during an incident, fix the runbook in the postmortem's action items.
