# Load testing

Deliverables for the 1K -> 100K user simulation (`load-test` label). `GET /health` must not be used as a benchmark.

- Configurable simulator (user tier, ramp-up, arrival rate, weighted personas) combining real browser flows with protocol traffic — done (#54), see [User-interaction simulator](#user-interaction-simulator)
- [`REPORT.md`](REPORT.md): all 7 tiers (1K, 5K, 10K, 25K, 50K, 75K, 100K) with VUs, RPS, p50/p95/p99, Web Vitals, error rate, DB load, replicas, cost, plus the bottleneck and tuning log — in progress: the low tiers on one local machine are measured; the cluster runs on dev are not done yet
- [Running a tier on dev](#running-a-tier-on-dev) from GitHub Actions — 1K, 5K and 10K run (see REPORT.md)
- [Running the high tiers with a distributed generator](#running-the-high-tiers-with-a-distributed-generator) (25K-100K, #344)

## Load-test mode (#37)

The environment under test runs with `LOAD_TEST_MODE=true` (web and worker). It is refused at start-up on the
production deployment (`DEPLOY_ENV=prod`, set by the Helm chart), so it can only ever be switched on in dev or a
dedicated load-test cluster.

| What | In load-test mode | Why |
|---|---|---|
| LLM | the offline mock model, whatever `LLM_PROVIDER` / keys say, answering after `LOAD_TEST_LLM_LATENCY_MS` (default 900 ms, +-50 %) | no metered API cost; the delay keeps worker concurrency and queue age realistic |
| Telegram, Meta (WhatsApp, Instagram, Messenger), amoCRM, Bitrix24, Google | answered in-process by fakes with the response shapes the adapters parse, after `LOAD_TEST_FAKE_LATENCY_MS` (default 150 ms, +-50 %) | real webhook and CRM-sync code paths run end to end without touching real accounts |
| any other public host (owner webhooks, ...) | a fake `200 {"ok":true}` | a test can never message a real person or call a paid service |
| LLM provider hosts reached directly | `503` | would mean a configuration bug, never a bill |
| cluster-internal and private hosts (OTel Collector, the app itself) | real network | telemetry keeps working under load |
| SMTP | a fake transport (200 ms) | no mail leaves the process |
| client identity for per-IP limits | the `x-load-test-client` header (letters, digits, `-`, `_`; ignored outside load-test mode) | one load generator acts as thousands of visitors instead of one throttled address |

The per-project limits (`inbound:<project>` 120 messages a minute) still apply: spread load over enough seeded bots.
Edge limits (Traefik) protect production and are raised for the load-test environment by its values file; the run
measures the application, not the rate limiter.

## Seeded test tenants

```bash
# against the load-test database, with that environment's ENCRYPTION_KEY (channel credentials are encrypted with it)
npm run loadtest:seed -- --bots 50 --history 40 --out load-test/.tenants.json
```

Each bot is created through the same code as a real sign-up (`generateBot` + `createProject`, minus the captcha):
price list, working hours Mon-Sat, the website widget, a fake Telegram bot (webhook secret included) and a Bitrix24
hook answered by the fakes, plus `--history` synthetic dialogs with leads in every status so owner search and filters
have rows. Everything is labelled as load-test data (niche `load-test`, names `LT n ...`, customers `LT Customer n`,
numbers `+7 700 000 xx xx`). The output file holds admin tokens, so it is git-ignored (`/load-test/.tenants*.json`)
and written with mode 600:

```json
{ "createdAt": "...", "appUrl": "https://app.slotflow.localhost:8443",
  "tenants": [{ "projectId": "...", "name": "LT 1 ...", "locale": "ru", "adminToken": "...", "adminUrl": ".../ru/bot/...",
                "widgetKey": "...", "telegram": { "channelId": "...", "webhookSecret": "...", "botId": 900000000 } }] }
```

Seeding 3 bots with 5 dialogs each took 0.8 s against a local Postgres 16.

## User-interaction simulator

`load-test/` holds a k6 suite (k6 + `k6/browser`): protocol virtual users for four personas and real headless Chromium
visitors that report Core Web Vitals (`browser_web_vital_lcp`, `_fcp`, `_inp`). It never calls `/health`, `/api/live` or
`/api/ready`, and it relies on load-test mode (#37), so no metered API is touched.

```bash
npm run loadtest:seed -- --bots 50 --history 40 --out load-test/.tenants.json   # tenants and admin tokens (git-ignored)
npm run loadtest -- --tier 10K --base https://dev.<domain>.kz --ramp 300 --hold 600 --dry-run   # print the plan only
npm run loadtest -- --tier 10K --base https://dev.<domain>.kz --ramp 300 --hold 600             # run it (needs k6 on PATH)
```

| Parameter | Flag | Default |
|---|---|---|
| Tier | `--tier 1K\|5K\|10K\|25K\|50K\|75K\|100K` | `1K` |
| Ramp-up / hold (seconds) | `--ramp`, `--hold` | 300 / 600 |
| Share of the tier online at once | `--concurrency` | 0.05 |
| Persona weights (JSON) | `--weights '{"visitor":0.5,"customer":0.3,"owner":0.1,"webhook":0.1}'` | 60 / 25 / 10 / 5 |
| Share of visitors in real Chromium, cap | `--browser-share`, `--max-browser-vus` | 0.10, 50 |
| Protocol only | `--no-browser` | off |
| Arrival rate | derived per persona (below); raise `--concurrency` for a harder run | |

Personas (what each does is in `load-test/k6/main.js`):

| Persona | Weight | Journey | Session | Requests |
|---|---|---|---|---|
| visitor | 60% | landing, niche page, widget config, blog; a share runs in real Chromium | 60 s | 4 |
| customer | 25% | widget chat: question, poll for the AI answer, booking request with phone | 180 s | 12 |
| owner | 10% | dashboard: project, dialogs, search by name and phone, leads filter, bookings, analytics | 240 s | 15 |
| webhook | 5% | Telegram webhooks with the channel secret (reply pipeline and CRM sync run on the fakes) | 30 s | 3 |

### Little's Law

For each persona `L = lambda x W`: `L` concurrent users (= VUs while in a session), `lambda` session arrival rate per
second, `W` mean session length in seconds including think time. Then `target RPS = sum(lambda x requests per session)`.

Example, tier 10K with the defaults: 10 000 x 5% = **500 online at once** (`L`). Customers are 25% of those, so
`L = 125`, `W = 180 s`, `lambda = 125 / 180 = 0.69` sessions/s, `x 12 requests = 8.3 RPS`. Adding the other personas the
plan is about 34 RPS and 500 concurrent users. `maxVUs = L x 1.5` headroom lets slow responses pile up without
throttling the arrival rate (k6's `ramping-arrival-rate` is open-model: it keeps arriving even when the system is slow,
which is what exposes saturation). `npm run loadtest -- --tier <T> --dry-run` prints the whole table for any tier.

Plan for each tier with the defaults (`--dry-run` is authoritative):

| Tier | Online at once | Target RPS | Protocol VUs (max) | Browser VUs |
|---|---|---|---|---|
| 1K | 50 | 3.4 | 72 | 3 |
| 100K | 5 000 | 340 | 7 425 | 50 |

Real Chromium is capped (about 0.5 CPU and 400 MB each) and replaces protocol visitors one-to-one, so from 25K up the
browser users measure frontend degradation (LCP, INP, UI errors) while protocol users load the backend and database.
The defaults are a model of a quiet hour; a stress run uses `--concurrency 0.2` or more, and the report states which
value each tier used. Thresholds (failed requests < 1%, per-persona p95, LCP p75 < 2.5 s, INP p75 < 200 ms) live in
`load-test/k6/main.js`.

The planning math (`load-test/lib/plan.js`) has no dependencies and is unit-tested in `tests/load-plan.test.ts`.
Running the tiers and the results are #55; the k6 skill from the skills inventory is #59.

## Running a tier on dev

`.github/workflows/load-test.yml` runs one tier from inside the AKS cluster against `https://dev.slotflow.kz` and
puts dev back afterwards. Start it from **Actions -> Load test (dev) -> Run workflow** and pick the tier, ramp,
hold, concurrency and number of real-Chromium visitors. It:

1. reads the release dev is running (`helm status`) and builds the generator image (`Dockerfile` target
   `loadtest`: the repo with dev dependencies, k6 and Chromium) **from that commit**, so the seeder matches the
   deployed schema;
2. runs `helm upgrade --reuse-values -f infra/k8s/kind/values-loadtest.yaml --set loadTest.enabled=true ...`:
   load-test mode on (mock LLM and fakes for every messenger and CRM), the edge rate limits raised, and the
   generator Job (`infra/helm/slotflow/templates/loadtest-job.yaml`) started. The Job refuses to run if
   `LOAD_TEST_MODE` is not `true`, and the chart refuses `loadTest.enabled` on the prod release;
3. the Job seeds 200 labelled test bots (`niche = 'load-test'`, names `LT n ...`) and runs the tier; the workflow
   waits, saves the generator log and k6 summary as an artifact, and writes the headline numbers to the run summary;
4. always rolls dev back to the release that was live before (`helm rollback`), which turns load-test mode off,
   restores the edge limits and removes the Job.

It shares the `deploy-dev` concurrency group with `deploy.yml`, so a deploy waits for a run and the reverse.
Grafana panels for the run window are exported by hand from `obs.slotflow.kz`.

Before the first run: dev must be running a commit that contains the `loadtest` Dockerfile target (any deploy of
`main` after this change), and the node pool needs room for the generator (2 CPU requested, 4 limit). From about
the 50K tier one generator pod may become the bottleneck: if the summary shows `dropped_iterations`, the run is
invalid, as the plan in `docs/superpowers/plans/2026-12-12-load-tier-runs.md` says.

Seeded bots stay in the dev database after a run. To remove them:

```sql
DELETE FROM projects WHERE niche = 'load-test';
```

## Running the high tiers with a distributed generator

The in-cluster generator ends between 10K and 25K: one k6 pod needs more than 3 GiB at 25K and no node has it free
under the 6 vCPU quota (`REPORT.md`, "Where the cluster run ends"). `.github/workflows/load-test-external.yml` (#344)
keeps the application, the data and load-test mode exactly as above and moves only the **generator** out of the
cluster, onto GitHub-hosted runners (4 vCPU, 16 GB each, free for a public repository):

```
prepare ── seeds 200 test bots in dev (chart: loadTest.seedOnly=true; the Job seeds, then only waits)
   │       and fixes a common start time for all shards
   ├── generate (matrix, N shards) ── fetch tenants from the seed pod (kubectl exec, never printed or uploaded)
   │        └─ for each tier: wait for its slot, run k6 with execution segment i/N of the tier, raw samples to csv.gz
   ├── monitor ── every minute: dev HPA replicas, DB connections (pg_stat_activity), pod CPU/memory, one prod request
   ├── report ── load-test/aggregate.mjs merges the raw samples of all shards: exact p50/p95/p99, errors, RPS, Web Vitals
   └── cleanup (always) ── helm rollback to the release that was live before: load-test mode off, seed Job removed
```

Start it from **Actions -> Load test (dev, distributed generator) -> Run workflow** with the tiers to run back to back
(default `25K,50K,75K,100K`), the number of shards (default 4), ramp, hold, concurrency and Chromium visitors.

- **Exact split.** Each shard runs the same tier with `--execution-segment i/N:(i+1)/N`; k6 divides every arrival rate
  and VU count of the plan between the shards, so together they run the plan of `--dry-run`, not N copies of it.
- **Synchronized.** All shards sleep until the same slot start (`start_at + i x (ramp + hold + 180 s)`) and record when
  they really started; the report shows the skew.
- **Exact percentiles.** Percentiles cannot be averaged across shards, so every shard keeps its raw samples
  (`k6 run --out csv=raw-<tier>.csv.gz`) and the report job computes p50/p95/p99 over all of them
  (`load-test/lib/aggregate.mjs`, unit-tested in `tests/load-aggregate.test.ts`).
- **Generator headroom.** Each shard samples its own memory and load average (`runner.txt` in the artifact), so a slow
  generator can be told apart from a slow application; `dropped_iterations` above zero still marks a row as caveated.
- **Different network path.** The in-cluster runs crossed only the cluster's ingress; these requests cross the internet
  from GitHub's data centers to Sweden Central, so their latency includes that round trip. Compare tiers of the same
  method, not the two methods, or run a low tier with both as a baseline.

Run it locally the same way, for example two shards of the 5K tier against a local app:

```bash
node load-test/run.mjs --tier 5K --base http://localhost:3000 --segment 0:1/2 --segment-sequence 0,1/2,1 \
  --summary results/shard-0/summary-5K.json --out csv=results/shard-0/raw-5K.csv.gz &
node load-test/run.mjs --tier 5K --base http://localhost:3000 --segment 1/2:1 --segment-sequence 0,1/2,1 \
  --summary results/shard-1/summary-5K.json --out csv=results/shard-1/raw-5K.csv.gz &
wait; node load-test/aggregate.mjs --dir results --tiers 5K --ramp 300 --hold 600
```
