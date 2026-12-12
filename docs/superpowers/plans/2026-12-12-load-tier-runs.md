# Load tier runs (1K to 100K) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Written with the **writing-plans** skill (installed under `.agents/skills/writing-plans/`) for issue #55. It is a plan, not a result: no tier has been run, and `docs/load-testing/REPORT.md` must not be filled before the runs happen.

**Goal:** Run the seven load tiers against a deployed dev or load-test environment and write `docs/load-testing/REPORT.md` from the measured numbers.

**Architecture:** The k6 suite (`npm run loadtest`, #54) drives an environment started with `LOAD_TEST_MODE=true` (fake LLM and external APIs, #37) and seeded tenants (`npm run loadtest:seed`). Prometheus and Grafana (#51) provide server-side numbers; the report joins them with k6's summary per tier.

**Tech Stack:** k6 and k6/browser, Helm chart `infra/helm/slotflow`, Grafana dashboards, Postgres through CloudNativePG, Azure AKS (ADR 0008).

**Spec:** issue #55; `docs/load-testing/README.md`; `docs/infra/finops.md` (cost model); `docs/adr/0009-queue-cache-rate-limits-stay-in-postgres.md` (what to measure).

## Global Constraints

- Tiers are exactly: 1K, 5K, 10K, 25K, 50K, 75K, 100K users.
- `LOAD_TEST_MODE=true` is refused when `DEPLOY_ENV=prod`; the runs never touch production.
- A run is valid only with a configured ramp (`--ramp`) and hold (`--hold`); the report states both.
- `REPORT.md` columns per tier: VUs, RPS, p50 / p95 / p99, Web Vitals (LCP, FCP, INP), error rate, DB CPU, replicas, cost, bottleneck and tuning log.
- No number in the report without a saved k6 summary file and a Grafana export for the same run.

## Review Focus

- A tier whose generator is the bottleneck (k6 CPU above 80 %, dropped iterations) reads as a server limit; expected: the report marks it invalid and reruns with more generators.
- Rate limits (per project 120 messages a minute, per IP at the edge) masking real capacity; expected: enough seeded bots and the load-test edge values, so errors are 5xx and not 429.
- Queue backlog hidden by averages; expected: `cnpg_slotflow_queue_oldest_due_seconds` plotted per tier next to the 120 s SLO.
- Cost per tier computed from list prices instead of the run; expected: node-hours actually used, from the autoscaler, times the price in `finops.md`.
- Database saturation blamed on the queue; expected: `pg_stat_statements` top statements saved per tier (ADR 0009 reopen conditions).

---

### Task 1: Prepare the environment

**Files:**
- Modify: `infra/helm/slotflow/values-dev.yaml` (only if the load-test values are missing): `LOAD_TEST_MODE`, raised edge limits
- Create: `load-test/results/.gitkeep` (results stay git-ignored)

**Interfaces:**
- Consumes: a cluster from `infra/terraform` (#44), the platform add-ons from `infra/k8s/platform/install.sh`
- Produces: a base URL `LT_BASE` and a tenants file `load-test/.tenants.json` (mode 600, git-ignored)

- [ ] **Step 1:** Deploy the chart with `LOAD_TEST_MODE=true`: `helm upgrade --install slotflow infra/helm/slotflow -n slotflow-dev -f infra/helm/slotflow/values-dev.yaml --wait --atomic`
- [ ] **Step 2:** Check readiness: `curl -fsS "$LT_BASE/api/ready"` → HTTP 200
- [ ] **Step 3:** Seed 200 bots: `npm run loadtest:seed -- --bots 200 --history 40 --out load-test/.tenants.json`. Expected: the file lists 200 tenants.
- [ ] **Step 4:** Dry run: `npm run loadtest -- --tier 1K --base "$LT_BASE" --dry-run` → prints the plan, exit 0

### Task 2: Calibrate with the 1K tier

**Files:**
- Create (not committed): `load-test/results/1K/summary.json`, `load-test/results/1K/grafana.json`

**Interfaces:**
- Consumes: Task 1's `LT_BASE` and tenants file
- Produces: the first measured row and the generator-health check used for every later tier

- [ ] **Step 1:** Run: `npm run loadtest -- --tier 1K --base "$LT_BASE" --ramp 300 --hold 600`
- [ ] **Step 2:** Confirm validity: k6 reports no dropped iterations and the generator host stays under 80 % CPU. If not, stop and add a generator before going on.
- [ ] **Step 3:** Export the Grafana dashboard panels for the run window next to the summary.
- [ ] **Step 4:** Record the row for the report (see Task 4).

### Task 3: Run the remaining tiers in order

**Files:**
- Create (not committed): one results folder per tier, as in Task 2

**Interfaces:**
- Consumes: Task 2's validity check
- Produces: a row and a bottleneck note per tier

- [ ] **Step 1:** For each of 5K, 10K, 25K, 50K, 75K, 100K: raise `node_max` or the replica counts only for the run, run `npm run loadtest -- --tier <T> --base "$LT_BASE" --ramp 300 --hold 600`, and keep the summary and the Grafana export.
- [ ] **Step 2:** After each tier read, in this order: error rate, p95 against the 1 s SLO, `queue_oldest_due_seconds`, database CPU, top `pg_stat_statements`. Stop climbing at the first tier that breaks an SLO and file the bottleneck as a `bug` + `load-test` issue (#42).
- [ ] **Step 3:** After every tier restore the scaling settings and note node-hours used.

### Task 4: Write the report

**Files:**
- Modify: `docs/load-testing/REPORT.md` (create if missing), `docs/load-testing/README.md` (status line), `docs/infra/finops.md` (replace modelled peak rows with measured ones)
- Test: `tests/load-plan.test.ts` stays green; no new test (documentation of measurements)

**Interfaces:**
- Consumes: the summaries and exports from Tasks 2-3
- Produces: `REPORT.md` with one row per tier run and a clearly marked "not run" for the rest

- [ ] **Step 1:** Write the table with the columns from Global Constraints; for a tier that was not run write `not run` and the reason.
- [ ] **Step 2:** Write the bottleneck and tuning log: what broke, the evidence, the change, the before and after numbers (this feeds #42).
- [ ] **Step 3:** Update ADR 0009's "when to revisit" with the measured queue and database figures.
- [ ] **Step 4:** Commit: `docs: load tier results (Refs #55)`

### Task 5: Close the issue honestly

- [ ] **Step 1:** Post the Engineer comment on #55 with the environment, the tiers actually run and the links to the files.
- [ ] **Step 2:** Post the QA comment ticking each criterion with its evidence; if tiers above a limit were not run, say so and leave #55 open for them.
