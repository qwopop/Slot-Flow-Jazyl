# incident-triage: tabletop drill on SlotflowQueueBacklog (#208)

**TABLETOP DRILL, not an incident.** No alert fired, no cluster was queried, and no trace, log or user impact below is an observation. The drill checks that the worksheet can be built from the repo and that each runbook step is true of the code and the chart, so the steps work when a real page comes in. The live game day with real failures is #56.

## 1. Every alert's runbook link resolves

```text
$ node .agents/skills/incident-triage/scripts/triage-note.mjs --check
ok      SlotflowDown -> docs/infra/RUNBOOKS.md#slotflowdown
ok      SlotflowErrorBudgetFastBurn -> docs/infra/RUNBOOKS.md#slotflowerrorbudgetburn
ok      SlotflowErrorBudgetSlowBurn -> docs/infra/RUNBOOKS.md#slotflowerrorbudgetburn
ok      SlotflowLatencyP95High -> docs/infra/RUNBOOKS.md#slotflowlatencyp95high
ok      SlotflowQueueBacklog -> docs/infra/RUNBOOKS.md#slotflowqueuebacklog
ok      SlotflowWorkerStalled -> docs/infra/RUNBOOKS.md#slotflowworkerstalled
ok      SlotflowJobsFailing -> docs/infra/RUNBOOKS.md#slotflowjobsfailing
ok      SlotflowDatabaseDown -> docs/infra/RUNBOOKS.md#slotflowdatabasedown
ok      SlotflowDatabaseDiskFilling -> docs/infra/RUNBOOKS.md#slotflowdatabasediskfilling
ok      SlotflowPodCrashLooping -> docs/infra/RUNBOOKS.md#slotflowpodcrashlooping
```

## 2. The worksheet

`node .agents/skills/incident-triage/scripts/triage-note.mjs SlotflowQueueBacklog --mode drill --env slotflow-prod --started 2026-12-15T17:40:00Z` printed (headings shifted down two levels to fit this page):

### TABLETOP DRILL: no live telemetry was read; nothing below is a production observation

#### Alert

| Field | Value |
|---|---|
| Alert | `SlotflowQueueBacklog` (page) |
| Fires when | `max by (namespace) (cnpg_slotflow_queue_oldest_due_seconds) > 120` for 5m |
| Summary | {{ $labels.namespace }}: customers are waiting, the oldest due job is {{ $value \| humanizeDuration }} old |
| Environment | `slotflow-prod` |
| Started (UTC) | 2026-12-15T17:40:00Z |
| Coordinator | |

#### Impact

- Who is affected (one tenant or all, which channels): unknown
- Since when, and is it still happening: unknown
- Customer messages waiting or lost: unknown

#### Runbook: SlotflowQueueBacklog (docs/infra/RUNBOOKS.md#slotflowqueuebacklog)

Commands assume `NS=slotflow-prod`.

Customers are waiting for replies.
- [ ] 1. Worker alive? See *SlotflowWorkerStalled*.
- [ ] 2. Worker alive but slow: `kubectl -n $NS logs deploy/slotflow-worker --since=10m | grep -i error`; usually the LLM
   provider is slow or rate-limited. The fallback chain switches providers; if every provider is down for long,
   `AI_KILL_SWITCH=true` stops all AI replies until it is removed.
- [ ] 3. Scale out: `kubectl -n $NS scale deploy/slotflow-worker --replicas=3` (jobs are claimed with `SKIP LOCKED`, so
   several workers never take the same job).

#### Evidence

| What | Value |
|---|---|
| Failing request's `trace_id` (Tempo) | |
| Matching log lines (Loki) | |
| Last deploy (`helm -n slotflow-prod history slotflow`) | |
| Last migration | |
| AI On-Call Responder packet (`docs/infra/oncall-responder.md`) | |

#### Diagnosis

- Confirmed:
- Suspected, not yet confirmed:
- Ruled out:

#### Action (needs the operator's go-ahead on prod)

- Next step:
- Rollback possible (`docs/infra/RUNBOOKS.md#roll-back-a-release`):

#### Close-out

- Time to detect / time to recover:
- Postmortem needed (page severity, or a game-day finding): yes
- Follow-up issues:

## 3. Each step checked against the repo

| Runbook claim | Checked in | Holds? |
|---|---|---|
| The alert reads `cnpg_slotflow_queue_oldest_due_seconds` | custom query `slotflow_queue` (`oldest_due_seconds`, a gauge) in `infra/k8s/platform/database/dev.yaml` and `prod.yaml`, exported by the CloudNativePG monitoring sidecar | yes, in both environments, so it fires even when the worker is down |
| `deploy/slotflow-worker` is the worker's name | `templates/worker-deployment.yaml` names it `{{ fullname }}-worker`, fullname is the release name, and both deploy jobs install release `slotflow` (`.github/workflows/deploy.yml`) | yes |
| Several workers never take the same job | `FOR UPDATE SKIP LOCKED` in the claim query, `src/server/queue.ts` | yes, so step 3 (scale out) is safe |
| The fallback chain switches providers | `src/server/llm/`, covered by `tests/fallback.test.ts` | yes |
| `AI_KILL_SWITCH=true` stops all AI replies | `env.killSwitch` in `src/server/env.ts` accepts `1` or `true`; the widget answers 503 while it is on | yes, but **the runbook does not say how to turn it on in the cluster**: the chart has no value for it, and `config` in the values is the only way into the ConfigMap. An on-call person would have to work out `helm upgrade --reuse-values --set config.AI_KILL_SWITCH=true` (or `kubectl set env`, which the next deploy reverts) under pressure |

## Result

The worksheet builds from the repo for every alert and the runbook is right on four of five points. Gap found: the kill-switch step has no command. It is left for the runbook's owner (deployment and on-call belong to the infra owner) and is listed in the #208 Engineer comment, not changed here.

**Follow-up:** fixed in #212. `RUNBOOKS.md` now has *Pause all AI replies (kill switch)*, which sets it through Key Vault so the next deploy does not revert it, and the `SlotflowQueueBacklog` step links to it.
