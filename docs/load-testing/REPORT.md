# Load test report

Issue #55. Status: **in progress.** Three sets of runs. The newest, with a distributed generator, find the cluster's **breaking point at 25K** (27.7 % errors) and its **root cause: the dev database restarts at its 512 MiB memory limit from 10K on** (sections "25K with the distributed generator" and "Root cause"). 50K was cancelled when the ingress, shared with prod, refused connections. 75K and 100K were not run on this cluster. **On the dev cluster (AKS):** 1K, 5K and 10K ran with the plan's ramp 300 s and hold 600 s on 15 December 2026 (section below); the 25K cluster run failed four times on 16-17 December and **ends at the generator's memory, not at the application** (section "Where the cluster run ends"). **On one local machine:** 1K-25K on 15 December 2026, from the run files in [`runs/2026-12-15-local/`](runs/2026-12-15-local/); [`extract.py`](runs/2026-12-15-local/extract.py) reads them back. Do not read the local rows as cluster capacity: the server, the database and the load generator shared 4 CPUs, and there was no network between them.

## All 7 tiers at a glance (cluster)

One row per cluster run against `https://dev.slotflow.kz` on AKS (3 × `Standard_B2s_v2`, shared by dev, prod and the platform; no node can be added under the 6 vCPU quota), load-test mode, ramp 300 s, hold 600 s, `--concurrency 0.05`. "In-cluster": k6 in a pod inside AKS, 4 Chromium visitors. "Distributed": k6 on 4 GitHub-hosted runners, 8 Chromium visitors, merged from the raw samples of all shards. The in-cluster runs did not record DB or HPA numbers. Details and the root cause are in the sections below.

| Tier | Target users / online at once | Generator | VUs peak / max (incl. Chromium) | RPS hold (plan) | API p50 / p95 / p99 | LCP p95 / FCP p95 | Error rate | DB CPU peak / connections peak | Web / worker replicas (Pending) | Cost estimate | Run |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1K | 1,000 / 50 | in-cluster | - / 52 | 2.1 whole run (3.4) | 15 / 52 / 93 ms | 742 / 742 ms | 0.00 % | not recorded | not recorded (HPA min 2 / 1) | ~$0.08 | [49622129732](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49622129732) |
| 5K | 5,000 / 250 | in-cluster | - / 254 | 11.5 whole run (17) | 14 / 55 / 100 ms | 917 / 917 ms | 0.00 % | not recorded | not recorded | ~$0.08 | [49631269047](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49631269047) |
| 10K | 10,000 / 500 | in-cluster | - / 505 | 23.0 whole run (34) | 14 / 56 / 92 ms | 1,050 / 1,050 ms | 0.00 % | not recorded | not recorded | ~$0.08 | [49636742112](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49636742112) |
| 10K | 10,000 / 500 | distributed | 417 / 513 | 35.4 (34) | 193 / 711 / 45,599 ms | 1,160 / 1,148 ms | **16.45 %** | 551 m / 137 † | 3 / 1 (0) | ~$0.08 | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) |
| 25K | 25,000 / 1,250 | distributed | 910 / 1,282 | 90.6 (84.9) | 182 / 708 / 60,001 ms | 1,128 / 1,120 ms | **42.16 %** | 563 m / 14 | 6 / 1 (3) | ~$0.08 | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) |
| 25K | 25,000 / 1,250 | distributed (first run) | 1,431 / 1,521 | 80.9 (84.9) | 339 / 45,499 / 60,001 ms | 1,564 / 1,524 ms | 27.7 % | not recorded | not recorded | ~$0.08 | [50061518906](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50061518906) |
| 50K | 50,000 / 2,500 | distributed | 3,184 / 3,296 | 164.5 (169.8) | 209 / 14,476 / 60,000 ms | 1,244 / 1,244 ms | **61.85 %** | 328 m / 9 | 6 / 1 (3) | ~$0.08 | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427), **partial**: cancelled when prod failed 3 probes |
| 75K | 75,000 / 3,750 | | | (255) | | | | | | | **not run**: past the breaking point, and 50K took the shared ingress down |
| 100K | 100,000 / 5,000 | | | (340) | | | | | | | **not run**: same |

- **† 137 connections** is the 14:18 sample, right after the database restarted at its memory limit and every client reconnected at once (section "Root cause"). The other 10K samples were 1-12.
- **DB CPU** is the CloudNativePG instance pod (`kubectl top`), in millicores, peak over the tier's window.
- **Cost estimate** is the extra cost of one 18-minute tier slot: the three nodes run anyway and none can be added, so 3 nodes × 0.3 h × ~$0.09 per node-hour (approximate list price for `Standard_B2s_v2`, not read from the bill), about $0.08. The distributed generator runs on GitHub-hosted runners, $0 for a public repository; the LLM and messengers are faked in load-test mode, so model cost is $0 (`docs/infra/finops.md`).
- **INP p95** (distributed runs only): 40 ms at 10K, 24 ms at 25K and 50K. The pages stay responsive; the failures are in the API.
- **Numbers for run 50068725427** come from the re-merge of its artifacts, run [50084448968](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50084448968) (`load-test-aggregate.yml`, #356), after the cancel cut its 50K files short.
- **Not in this report:** Grafana / OpenTelemetry screenshots of the run windows (14:06-14:57 UTC on 17 December, `obs.slotflow.kz`).

## Cluster runs on dev (AKS)

Run with `.github/workflows/load-test.yml` from inside the AKS cluster against `https://dev.slotflow.kz` (through the Traefik ingress and TLS), in load-test mode (mock LLM, fake messengers and CRMs). Ramp 300 s, hold 600 s, `--concurrency 0.05`, 4 real Chromium visitors per tier. The numbers are k6's end-of-run summary, copied from each run's log (`Save the k6 summary` step); the full k6 log and JSON summary are the run's artifact.

| Tier | Actions run | Max VUs (k6) | Requests | Measured RPS (whole run) | API p50 / p95 / p99 | Error rate | LCP p95 / FCP p95 (Chromium) | Browser request p95 | Dropped iterations |
|---|---|---|---|---|---|---|---|---|---|
| 1K | [49622129732](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49622129732) | 52 | 2,062 | 2.1 | 14.8 / 51.8 / 93.4 ms | 0.00 % | 742 / 742 ms | 366 ms | 1 |
| 5K | [49631269047](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49631269047) | 254 | 10,927 | 11.5 | 13.8 / 55.1 / 99.9 ms | 0.00 % | 917 / 917 ms | 441 ms | 3 |
| 10K | [49636742112](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49636742112) | 505 | 22,072 | 23.0 | 13.5 / 55.9 / 91.7 ms | 0.00 % | 1,050 / 1,050 ms | 567 ms | 5 |
| 25K, in-cluster generator | [49736654882](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49736654882), [49996017511](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49996017511), [50005650117](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50005650117), [50008710062](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50008710062) | | | | | | | | **no result**: generator evicted for memory, see below |
| **25K, distributed generator** | [50061518906](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50061518906) | 1,521 | 66,784 | 68.4 (hold 80.9) | 339 / 45,499 / 60,001 ms | **27.7 %** | 1,564 / 1,524 ms | 1,317 ms | 770 · **breaking point**, see "25K with the distributed generator" |
| 10K, 25K, 50K, distributed, second run | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) | | | | | | | | **cancelled in 50K** by the prod guard; database restarts found, see "Root cause: the dev database restarts under load" |
| 75K · 100K | | | | | | | | | **not run**: beyond the breaking point, and 50K already took the shared ingress down |

**What the cluster rows show.** From 1K to 10K (10x the load) the API p95 stays at 52-56 ms and p99 under 100 ms, with no failed request. The cluster's p95 is higher than the local one (13-17 ms) because every request crosses the ingress, TLS and the network instead of loopback. The first thing that moves is the browser: LCP p95 rises from 742 ms to 1,050 ms, and the browser's own request p95 from 366 to 567 ms. That is still inside the "good" LCP band (2.5 s). Dropped iterations (1, 3, 5) grow with the tier, which the plan reads as the generator pod (1.5 CPU limit) starting to fall behind, so the 10K row is valid with a caveat.

## 25K with the distributed generator (17 December)

Run [50061518906](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50061518906) (#344) moved k6 off the cluster: dev seeded 200 test bots in load-test mode as before, and four GitHub-hosted runners (4 vCPU, 16 GB each) ran the 25K plan as four exact k6 execution segments, ramp 300 s, hold 600 s, `--concurrency 0.05`, 8 real Chromium visitors. The report job merged the raw samples of all four shards (`load-test/aggregate.mjs`), so the percentiles are over every request, not averages of shards.

| 25K, all shards merged | Value |
|---|---|
| Online at once (plan) / target RPS | 1,250 / 84.9 |
| VUs peak / max (4 shards) | 1,431 / 1,521; shards started within 15 s of each other |
| Requests / RPS whole run / hold / peak 60 s | 66,784 / 68.4 / 80.9 / 148.4 |
| API p50 / p75 / p95 / p99 | 339 / 708 / **45,499 / 60,001** ms |
| p95 by persona: visitor / customer / owner / webhook | 43.8 / 35.8 / 42.9 / 60.0 s |
| Failed requests | **27.7 %**: 16,015 HTTP 500 and 2,483 without any response (k6's 60 s timeout) |
| Checks passed | 68.4 % |
| Real Chromium: LCP p75 / p95, FCP p95, INP p95 | 1,356 / 1,564 ms, 1,524 ms, 24 ms (53 interactions) |
| Chromium's own requests p95 / p99 | 1,317 / 19,789 ms |
| Dropped iterations | 770 |

**Reading.** This is the first cluster measurement above 10K, and **dev breaks at 25K**: about one request in four fails, a fifth of them by hanging until the 60 s timeout. Half the requests still answer in under 340 ms, so the service is not down: it is saturated, with a long tail of requests that wait for a resource and then fail. The pages themselves stay fast for the few Chromium users (LCP p95 1.6 s, inside the "good" band), because the static pages are cheap and the queueing is in the API and database paths. The 770 dropped iterations are consistent with this: VUs held for 60 s by hung requests run out, so k6 cannot start new sessions on time. Each generator had 4 vCPU and 16 GB for about 380 VUs; its sampled memory and load are in `runner.txt` in each shard's artifact (not read for this report), and the next run prints them in the log.

**Not comparable one-to-one with the 1K-10K rows.** Those ran from inside the cluster; these requests cross the internet from GitHub's data centers to Sweden Central, which adds a round trip to every number. The p50 of 339 ms is mostly that path plus TLS, not load.

**What is missing, and why.** The run should also have recorded HPA replicas, DB connections, Pending pods and a prod probe every minute. A workflow bug passed the start time from the wrong step, so the monitor job stopped at once and recorded nothing. The same bug started each shard's tiers immediately rather than at a shared time; the shards still started within 15 s of each other. A second bug ended every shard after 25K: GitHub runs scripts with `bash -e`, and k6's exit code 99 (a threshold failed) stopped the loop, so **50K, 75K and 100K did not run**. Both are fixed (#344). Without the cluster samples, the cause of the 500s is not proven. The likely candidates, from the configuration: PgBouncer's pool of 20 server connections (`default_pool_size`, `infra/k8s/platform/database/dev.yaml`) behind up to 6 web and 4 worker pods; Postgres at 100 `max_connections` and 512 MiB; and HPA pods that cannot be scheduled because the three nodes are fully requested (no node can be added under the quota). Grafana (`obs.slotflow.kz`) has the run window, 13:28-13:45 UTC on 17 December, for whoever exports the panels.

**Not in the 1K-10K rows:** DB CPU and connections, HPA replica counts and Grafana screenshots of the run windows. They are in Grafana (`obs.slotflow.kz`) for the run times above but were not exported before the deadline.

**25K failures.** Run 49736654882 (16 Dec): the generator was running, but a transient `az aks command invoke` error ("Operation returned an invalid status 'OK'") ended the workflow and the rollback. Fixed by retrying every idempotent cluster call (#265, PR #266). Run 49996017511 (17 Dec): all workflow steps worked, including the rollback, but the generator Job failed about 75 s after it started, before k6 printed any metric. Its log was only in the artifact; #268 prints it in the run log so the cause can be read.

## Root cause: the dev database restarts under load (second distributed run)

Run [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) ran 10K, 25K and 50K with the fixed workflow (#344, PR #347), the same plan as above (4 shards, ramp 300 s, hold 600 s). This time the monitor sampled the dev namespace every minute. Its merge step stopped on the 50K shard files, which the cancel had cut off mid-write; the shards were merged again afterwards with `load-test-aggregate.yml` (run [50084448968](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50084448968)):

| Tier | Requests | VUs peak / max | RPS hold / peak 60 s | API p50 / p95 / p99 | Errors | LCP p75 / p95 | Dropped | Web replicas (Pending) | Prod probe worst |
|---|---|---|---|---|---|---|---|---|---|
| 10K | 27,386 | 417 / 513 | 35.4 / 56.6 | 193 / 711 / 45,599 ms | **16.45 %** | 1,044 / 1,160 ms | 81 | 3 (0) | 1.65 s |
| 25K | 68,031 | 910 / 1,282 | 90.6 / 156.7 | 182 / 708 / 60,001 ms | **42.16 %** | 1,004 / 1,128 ms | 269 | 6 (3) | 1.72 s |
| 50K, partial (cancelled) | 114,806 | 3,184 / 3,296 | 164.5 / 338.6 | 209 / 14,476 / 60,000 ms | **61.85 %** | 1,032 / 1,244 ms | 1,719 | 6 (3) | 15 s, 3 failed |

Errors rise with the tier, and this time **10K fails too** (16.45 %), where the in-cluster 10K of 15 December had none. The minute samples below show why. They and the k6 warnings are read from the job logs.

**Monitor, dev namespace (UTC, 17 December):**

| Time | Phase | Postgres memory (limit 512 MiB) | Postgres CPU | DB connections | Web replicas (Pending) |
|---|---|---|---|---|---|
| 14:05 | idle, seeded | 209 MiB | 13 m | 1 | 2 (0) |
| 14:09 | 10K ramping | 461 MiB | 229 m | 6 | 2 (0) |
| 14:12 | 10K | **519 MiB** | 495 m | 6 | 2 (0) |
| 14:17 | 10K hold | 506 MiB | 337 m | 1 | 3 (0) |
| 14:18 | 10K hold | **94 MiB: restarted** | 90 m | **137** (all clients reconnect) | 3 (0) |
| 14:22 | 10K hold | 32 MiB | 1 m | 1 | 3 (0) |
| 14:28 | 25K ramping | 504 MiB | 495 m | 14 | 3 (0) |
| 14:30 | 25K | **32 MiB: restarted** | 1 m | no answer | 3 (0) |
| 14:32-14:56 | 25K, 50K | 32 MiB most samples, brief climbs to 380-435 MiB | 1-563 m | mostly no answer | **6 (3 Pending)** |
| 14:56 | 50K | | | | prod failed 3 probes in a row: run cancelled |

**What k6 saw (per shard, four shards alike):**
- **10K:** about 30 request timeouts, and about 45 Chromium navigations that timed out after 30 s.
- **25K:** about 390 request timeouts per shard.
- **50K:** thousands of `dial: i/o timeout`, `connection refused` on the load balancer IP, and `unexpected EOF`. The ingress stopped accepting connections.

Each generator peaked at 2.7 GB of 16 GB. Its load average reached 4.0-4.3 on 4 vCPU, mostly from the two Chromium visitors per shard, so the browser numbers of the higher tiers carry that caveat.

**Reading.**
1. **The first bottleneck on the cluster is the dev database's memory limit.** From the start of 10K, Postgres climbs to its 512 MiB limit within five minutes and restarts. Every restart drops the pool and brings all clients back at once (137 connections). From 25K it restarts every few minutes and is down for most samples. The 500s and 60 s timeouts of the 25K rows follow from this. The application tier was not the limit: web never passed 3 replicas until the database was already failing.
2. **Second: no room to scale.** After 14:32 the HPA asked for 6 web pods and 3 stayed Pending. The three nodes are fully requested, and the 6 vCPU quota allows no fourth node.
3. **Third: the shared ingress.** At 50K the Traefik ingress, shared by dev and prod, refused connections. Prod failed three probes in a row, and the guard added in #344 stopped the run as designed. This is why 75K and 100K were not run: on this cluster they would load production, not measure dev.
4. **Not explained: why the in-cluster 10K run passed (15 December).** Same plan and same database limit, but 0 errors. One difference is the data: on 17 December the database already held the seeded bots and dialogs of every earlier run. It was not measured further.

The fix is "Fix 2" in the tuning log below.

## Where the cluster run ends (25K and above)

Run [50008710062](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50008710062) (17 Dec, generator limit raised to 4 GiB in #283) got through seeding and ran for about 17 minutes. Then the node evicted the generator pod. The workflow's pod diagnostics (#283) printed this event:

> `Evicted pod/slotflow-loadtest-45-8ckbv: The node was low on resource: memory. Threshold quantity: 100Mi, available: 90224Ki. Container k6 was using 3057252Ki, request is 1Gi, has larger consumption of memory.`

Exit code 137, so k6 printed no summary and the run has no usable numbers. We do not report the partial run.

**Why, from what was measured on the cluster (`kubectl top nodes`, 17 Dec):**

| Node (B2s_v2, 2 vCPU, about 5.8 GiB allocatable) | Memory in use | Memory requested by pods | CPU requested |
|---|---|---|---|
| vmss000000 | 3,284 MiB (56 %) | 2,518 MiB | 1,442 m (75 %) |
| vmss000001 | 2,902 MiB (50 %) | 2,582 MiB | 1,520 m (80 %) |
| vmss000002 | 3,786 MiB (65 %) | 3,476 MiB | 1,790 m (94 %) |

- The generator at 25K (about 1,257 VUs plus Chromium) needs more than 3 GiB. At most 2.5-3.5 GiB is free on any node, and the platform, dev and prod already sit on them. The generator requests 1 GiB but may use 4 GiB, so the scheduler places it and the node then runs out of memory.
- Raising the memory request to 4 GiB does not help: no node has that much unrequested memory, so the pod would stay Pending.
- Adding a node is not possible. Azure for Students allows 6 vCPU in swedencentral and the three nodes use all 6 (`docs/infra/finops.md`; the autoscaler reports "max node group size reached").
- The generator memory grows with the tier (about 2.4 MiB per VU, from 10K at 505 VUs to 25K at 1,257 VUs), so 50K, 75K and 100K need roughly 6, 9 and 12 GiB: more than one of these nodes has.

**Breaking point, stated plainly:** with the in-cluster generator, the generator ended the run between 10K and 25K. With the generator moved off the cluster (section above), the **application** breaks at 25K: 27.7 % of requests failed and p95 rose to 45 s. Up to 10K it showed no error and API p95 stayed at 52-56 ms. Nothing in this report claims capacity above 10K on this cluster.

**What it takes:** a generator outside the cluster quota. #344 adds one at no cloud cost: `.github/workflows/load-test-external.yml` keeps the seeding and load-test mode in the cluster but runs k6 as synchronized shards on GitHub-hosted runners (16 GB each), each with its own k6 execution segment, and merges their raw samples into exact percentiles (`docs/load-testing/README.md`, "Running the high tiers with a distributed generator"). Until its run is recorded here, the single-machine runs below (1K-25K) are the only numbers above 10K, and they are not cluster capacity.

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
2. **The first sign of saturation is the single worker** (fixed in #42, see the tuning log). Bot reply p95 rose from 6.9 s at 1K to 11.4 s at 25K, while HTTP latency stayed flat. Replies are produced by one worker process. The next tiers should be read with `queue_oldest_due_seconds` (the 120 s SLO) and worker replicas, which only the cluster run has.
3. **The mock model hands every test conversation to a human.** It does not know the seeded businesses' answers, so each conversation gets one reply and is handed off with the reason "unknown answer". That is the product's intended behaviour, not a load failure. But it means a load test does not exercise multi-turn AI dialogs; the seeded FAQ would need the persona's questions for that.
4. **Stopped at 25K on purpose.** At 25K the shared host reached 56 % CPU. Going higher on one machine would measure the generator fighting the server for CPU, not the app.

## Bottleneck and tuning log

### Fix 1: keep the worker's job slots full (#42)

**Bottleneck.** Bot reply p95 grew with the tier while HTTP latency stayed flat (point 2 above). The worker claimed a batch of jobs, ran it, and claimed the next batch only when the whole batch had finished. So one slow job (an LLM call, a follow-up) held up every job queued behind it.

**Change.** `src/worker/pool.ts` keeps up to `WORKER_CONCURRENCY` jobs (default 8) running. A slot is refilled as soon as its job ends, so a slow job no longer blocks the others. Follow-ups are polled at most once a second. On shutdown the worker waits for running jobs to finish.

**Before/after.** The 25K tier, run on the same machine with the same seed. Ramp 120 s, hold 300 s, 4 browser VUs. Every conversation was reset to AI mode before each run. *Before* is `main` at e6a8933; *after* is the same commit plus this change. Bot reply latency is measured on the website-chat channel, which got identical input in both runs (1,300 customer messages in 650 conversations). The Telegram webhook path deduplicates update ids left over from earlier runs, so its stored message count differed between the runs, and it is left out of the comparison.

| 25K tier, single machine | Before | After |
|---|---|---|
| Bot replies (web chat) | 650 | 650 |
| Bot reply p50 | 12.26 s | **3.09 s** |
| Bot reply p95 | 15.95 s | **3.91 s** |
| Bot reply p99 | 16.79 s | **4.11 s** |
| HTTP p95 (all requests) | 11.21 ms | 10.70 ms |
| HTTP errors | 0 % of 29,411 | 0 % of 26,804 |
| DB CPU max / avg | 38.0 % / 6.1 % | 15.8 % / 5.3 % |
| DB connections max | 18 | 18 |
| Host CPU max / avg | 56 % / 26.0 % | 46 % / 24.9 % |

**Reading.** Bot reply p95 drops about 4×, from 16 s to 4 s, with the same number of replies. HTTP latency and DB load stay about the same: the change removes waiting inside the worker and doesn't add load anywhere else. The DB CPU peak is lower, because jobs are claimed a few at a time rather than in bursts.

**Caveats.** These are single runs on one 4-CPU machine, using the mock model (its replies are instant, so real LLM latency comes on top). A cluster run should confirm the gain with `queue_oldest_due_seconds` and worker replicas.

### Fix 2: size the dev database like prod (#354)

**Bottleneck.** The dev CloudNativePG instance restarts at its 512 MiB memory limit from 10K on (section "Root cause"). Dev was sized below prod: 128MB `shared_buffers`, 256Mi request, 512Mi limit. Prod runs 256MB, 768Mi and 1536Mi.

**Change (PR #355).** `infra/k8s/platform/database/dev.yaml` gets prod's sizing. A dispatch-only workflow (`platform-db-dev.yml`) applies it, first printing the pod's restart count and last termination reason as evidence. Platform manifests had only been applied by hand through `install.sh`. Prod is untouched.

**Before/after.** *Before* is run 50068725427 above: restarts at 10K and 25K, 27.7 % errors at 25K in run 50061518906. *After:* **not measured yet.** It needs PR #355 merged and applied, then 10K and 25K re-run with `load-test-external.yml`. Its cleanup prints the database restart count.

## Still to do (cluster)

- [x] 1K, 5K and 10K on dev with `.github/workflows/load-test.yml`, ramp 300 s and hold 600 s (section "Cluster runs on dev").
- [x] 25K on dev with the distributed generator (#344, run 50061518906): **breaking point**, 27.7 % failed requests.
- [x] 50K on dev: started, and the run was cancelled by the prod guard when the shared ingress refused connections (run 50068725427).
- [ ] 75K and 100K: not run on this cluster on purpose. They would load production through the shared ingress, and the cluster is already past its breaking point at 25K.
- [x] Root cause of the 25K errors from the cluster samples: the dev database restarts at its 512 MiB memory limit (#354).
- [ ] Fix 2 applied (PR #355), then 10K and 25K re-run for the before/after.
- [ ] Grafana / OpenTelemetry screenshots for each run window (`obs.slotflow.kz`).
- [ ] Pod replicas from the HPA and node-hours per tier for the cost column (`docs/infra/finops.md`).
- [x] Before/after for fix 1 in #42 (worker job slots), locally at 25K.
- [ ] The same before/after on dev, at 25K and above.
