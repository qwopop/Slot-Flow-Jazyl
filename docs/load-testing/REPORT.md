# Load test report

Issue #55. Status: **in progress.** Four of the seven tiers were run on **one local machine** on 15 December 2026. None has been run on the dev cluster yet. Every number below comes from the run files in [`runs/2026-12-15-local/`](runs/2026-12-15-local/); [`extract.py`](runs/2026-12-15-local/extract.py) reads them back. Do not read these rows as cluster capacity: the server, the database and the load generator shared 4 CPUs, and there was no network between them.

## How the local runs were made

| | |
|---|---|
| Machine | 4 vCPU Intel Xeon 2.1 GHz, 15 GB RAM (a Claude Code cloud container) |
| App | commit `e320c7b` (main), `next build` + `next start`, one web process, one worker process (`npm run worker`) |
| Database | Postgres 16 + pgvector (`pgvector/pgvector:pg16`, pinned digest from `docker-compose.yml`), `max_connections=200`, `shared_buffers=1GB`, app pool `DB_POOL_MAX=10` |
| Mode | `LOAD_TEST_MODE=true`: mock LLM answering after 900 ms ±50 %, fakes for Telegram, Meta, CRMs and SMTP (README, "Load-test mode") |
| Data | `npm run loadtest:seed -- --bots 50 --history 40`: 50 labelled bots with 40 dialogs each |
| Generator | k6 v2.4.0 with k6/browser and Chromium, `npm run loadtest -- --tier <T> --base http://127.0.0.1:3000 --ramp 120 --hold 300 --max-browser-vus 4` |
| Load model | default persona weights and `--concurrency 0.05` (a quiet hour); ramp 120 s and hold 300 s instead of the plan's 300 / 600, to fit four tiers in one session |
| Browser visitors | capped at 4 real Chromium visitors per tier (the plan allows up to 50), because Chromium shares the 4 CPUs with the server |

## Results

| Tier | Online at once (plan) | Peak / max VUs (k6) | Target RPS (plan) | Measured RPS (whole run, incl. ramp) | Requests | API p50 / p95 / p99 | Error rate | LCP p95 / FCP p95 | Bot reply p50 / p95 / p99 | DB CPU peak / avg | DB connections peak | Host CPU peak / avg | Replicas | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1K | 50 | 19 / 52 | 3.4 | 2.1 | 995 | 6.3 / 17.1 / 28.8 ms | 0.00 % | 277 / 277 ms | 3.6 / 6.9 / 7.1 s | 6.8 % / 0.9 % | 11 | 65 % / 22 % | 1 web, 1 worker | $0 (local) |
| 5K | 250 | 77 / 254 | 17 | 11.1 | 5,339 | 4.8 / 13.2 / 20.1 ms | 0.00 % | 242 / 242 ms | 4.4 / 7.6 / 8.0 s | 7.5 % / 1.9 % | 14 | 44 % / 25 % | 1 web, 1 worker | $0 (local) |
| 10K | 500 | 148 / 503 | 34 | 22.5 | 10,799 | 4.4 / 13.1 / 18.0 ms | 0.00 % | 253 / 253 ms | 4.9 / 7.9 / 8.4 s | 12.8 % / 3.3 % | 17 | 46 % / 27 % | 1 web, 1 worker | $0 (local) |
| 25K | 1,250 | 364 / 1,257 | 84.9 | 58.0 | 27,864 | 4.5 / 14.3 / 21.6 ms | 0.00 % | 272 / 272 ms | 6.3 / 11.4 / 13.2 s | 22.5 % / 7.6 % | 17 | 56 % / 33 % | 1 web, 1 worker | $0 (local) |
| 50K | 2,500 | not run | 170 | | | | | | | | | | | |
| 75K | 3,750 | not run | 255 | | | | | | | | | | | |
| 100K | 5,000 | not run | 340 | | | | | | | | | | | |

Column notes:

- **API p50 / p95 / p99:** `http_req_duration` of every protocol request. Per persona p95: 1K visitor 10.4, customer 24.4, owner 21.6, webhook 32.9 ms; 25K visitor 7.9, customer 18.0, owner 16.3, webhook 21.1 ms. Every k6 threshold passed in every tier (`k6-output.txt`).
- **Measured RPS** averages the whole run, ramp included, so it is below the plan's steady-state target. k6 reports no per-phase rate.
- **LCP / FCP** come from the 4 real Chromium visitors. LCP equals FCP on these pages. **INP was not measured**: the visitor journey has no interaction, so k6 reports 0.
- **Bot reply** is the time from a customer's latest message to the bot's reply, from the database (`bot-reply-latency.sql`). It includes the 4 s debounce (messages close together are answered once) and the 900 ms mock model.
- **Dropped iterations:** 1, 3, 3 and 6 per tier, out of hundreds of sessions. The plan counts any dropped iteration as a sign of an overloaded generator, so these rows are marked **valid with a caveat**, not clean.
- **DB CPU** is `docker stats` of the Postgres container, where 100 % is one core. Host CPU is `vmstat`, which counts generator, Chromium, web, worker and database together.
- **Cost:** none, since the runs were local. Cluster cost per tier comes from the dev runs.

## What the local runs show

1. **The HTTP layer is not the bottleneck up to 25K.** p95 stays between 13 and 17 ms from 1K to 25K with no errors. The database peaked at 22 % of one core with at most 17 connections.
2. **The first sign of saturation is the single worker.** Bot reply p95 rose from 6.9 s at 1K to 11.4 s at 25K, while HTTP latency stayed flat. Replies are produced by one worker process. The next tiers should be read with `queue_oldest_due_seconds` (the 120 s SLO) and worker replicas, which only the cluster run has.
3. **The mock model hands every test conversation to a human.** It does not know the seeded businesses' answers, so each conversation gets one reply and is handed off with the reason "unknown answer". That is the product's intended behaviour, not a load failure. But it means a load test does not exercise multi-turn AI dialogs; the seeded FAQ would need the persona's questions for that.
4. **Stopped at 25K on purpose.** At 25K the shared host reached 56 % CPU. Going higher on one machine would measure the generator fighting the server for CPU, not the app.

## Bottleneck and tuning log

No change was made to the app in these runs, so there is no before/after pair yet (#42). Candidate for the cluster runs: worker concurrency or replicas, based on the bot-reply p95 trend above.

## Still to do (cluster)

- [ ] All 7 tiers on dev with `.github/workflows/load-test.yml` (README, "Running a tier on dev"), using the plan's ramp 300 s and hold 600 s.
- [ ] Grafana / OpenTelemetry screenshots for each run window (`obs.slotflow.kz`).
- [ ] Pod replicas from the HPA and node-hours per tier for the cost column (`docs/infra/finops.md`).
- [ ] Before/after numbers for each fix in #42.
