# Load test report

Issue #55. Status: **6 of 7 tiers measured on the cluster; 75K and 100K not run, because the cluster fails at 50K.** **The breaking point is 50K**: on 17 December run [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) (10K → 50K, distributed generator) failed 62 % of requests at 50K, the shared ingress refused connections, and **production stopped answering**, so the run's guard cancelled it (section "10K to 50K: where the cluster breaks"). The trouble starts earlier: from outside the cluster, **10K already fails 16 % of requests and 25K 42 %**, with the dev database unreachable for most of the run. Up to 10K with the generator inside the cluster (15 December), no request failed and API p95 stayed at 52-56 ms. **On one local machine:** 1K-25K on 15 December 2026, from the run files in [`runs/2026-12-15-local/`](runs/2026-12-15-local/); [`extract.py`](runs/2026-12-15-local/extract.py) reads them back. Do not read the local rows as cluster capacity: the server, the database and the load generator shared 4 CPUs, and there was no network between them.

## All 7 tiers at a glance (cluster)

Every row is a run against `https://dev.slotflow.kz` on AKS (3 × `Standard_B2s_v2` nodes shared by dev, prod and the platform; no node can be added under the 6 vCPU quota) in load-test mode, ramp 300 s, hold 600 s, `--concurrency 0.05`. "In-cluster" rows had k6 in a pod inside AKS with 4 Chromium visitors; "distributed" rows had k6 on 4 GitHub-hosted runners (4 vCPU, 16 GB each) with 8 Chromium visitors, merged from the raw samples of all shards (`load-test/aggregate.mjs`). The 1K-10K in-cluster runs did not record DB or HPA numbers.

| Tier | Target users / online at once | Generator | VUs peak / max (incl. Chromium) | RPS hold (plan) | API p50 / p95 / p99 | LCP p95 / FCP p95 | Error rate | DB CPU peak / connections peak | Web / worker replicas (pending pods) | Cost estimate | Run |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1K | 1,000 / 50 | in-cluster | - / 52 | 2.1 whole run (3.4) | 15 / 52 / 93 ms | 742 / 742 ms | 0.00 % | not recorded | not recorded (HPA min 2 / 1) | ~$0.08 | [49622129732](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49622129732) |
| 5K | 5,000 / 250 | in-cluster | - / 254 | 11.5 whole run (17) | 14 / 55 / 100 ms | 917 / 917 ms | 0.00 % | not recorded | not recorded | ~$0.08 | [49631269047](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49631269047) |
| 10K | 10,000 / 500 | in-cluster | - / 505 | 23.0 whole run (34) | 14 / 56 / 92 ms | 1,050 / 1,050 ms | 0.00 % | not recorded | not recorded | ~$0.08 | [49636742112](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49636742112) |
| 10K | 10,000 / 500 | distributed | 417 / 513 | 35.4 (34) | 193 / 711 / 45,599 ms | 1,160 / 1,148 ms | **16.45 %** | 551 m / 137 † | 3 / 1 (0) | ~$0.08 | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) |
| 25K | 25,000 / 1,250 | distributed | 910 / 1,282 | 90.6 (84.9) | 182 / 708 / 60,001 ms | 1,128 / 1,120 ms | **42.16 %** | 563 m / 14 | 6 / 1 (3) | ~$0.08 | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) |
| 25K (earlier) | 25,000 / 1,250 | distributed | 1,431 / 1,521 | 80.9 (84.9) | 339 / 45,499 / 60,001 ms | 1,564 / 1,524 ms | 27.7 % | not recorded | not recorded | ~$0.08 | [50061518906](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50061518906) |
| **50K** | 50,000 / 2,500 | distributed | 3,184 / 3,296 | 164.5 (169.8) | 209 / 14,476 / 60,000 ms | 1,244 / 1,244 ms | **61.85 %** | 328 m / 9 | 6 / 1 (3) | ~$0.08 | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427), **partial**: cancelled at 14:57 when prod went down |
| 75K | 75,000 / 3,750 | | | (255) | | | | | | | **not run**: the cluster already fails at 50K |
| 100K | 100,000 / 5,000 | | | (340) | | | | | | | **not run**: same |

- **† 137 connections** is one sample at 14:18, a minute before the database stopped answering the monitor; it is above the configured `max_connections` of 100, so it is not a steady state and is left unexplained. Every other 10K sample was 1-12.
- **DB CPU** is the CloudNativePG instance pod (`kubectl top`), in millicores; it has no CPU limit and a 512 MiB memory limit.
- **Cost estimate** is the extra cost of one 18-minute tier slot: the three nodes run anyway, and no node can be added, so it is 3 nodes × 0.3 h × ~$0.09 per node-hour (approximate list price for `Standard_B2s_v2`, not read from the bill), about $0.08. The distributed generator runs on GitHub-hosted runners, which cost $0 for a public repository. The LLM and messengers are faked in load-test mode, so model cost is $0 (`docs/infra/finops.md`).
- **INP p95** (distributed rows only; the in-cluster journey had no interaction): 40 ms at 10K, 24 ms at 25K and 50K. The pages stay responsive; the failures are in the API.
- **Not in this report:** Grafana / OpenTelemetry screenshots of the run windows (14:06-14:57 UTC on 17 December, `obs.slotflow.kz`); this report was written from a session that cannot reach that host.

## Cluster runs on dev (AKS)

Run with `.github/workflows/load-test.yml` from inside the AKS cluster against `https://dev.slotflow.kz` (through the Traefik ingress and TLS), in load-test mode (mock LLM, fake messengers and CRMs). Ramp 300 s, hold 600 s, `--concurrency 0.05`, 4 real Chromium visitors per tier. The numbers are k6's end-of-run summary, copied from each run's log (`Save the k6 summary` step); the full k6 log and JSON summary are the run's artifact.

| Tier | Actions run | Max VUs (k6) | Requests | Measured RPS (whole run) | API p50 / p95 / p99 | Error rate | LCP p95 / FCP p95 (Chromium) | Browser request p95 | Dropped iterations |
|---|---|---|---|---|---|---|---|---|---|
| 1K | [49622129732](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49622129732) | 52 | 2,062 | 2.1 | 14.8 / 51.8 / 93.4 ms | 0.00 % | 742 / 742 ms | 366 ms | 1 |
| 5K | [49631269047](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49631269047) | 254 | 10,927 | 11.5 | 13.8 / 55.1 / 99.9 ms | 0.00 % | 917 / 917 ms | 441 ms | 3 |
| 10K | [49636742112](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49636742112) | 505 | 22,072 | 23.0 | 13.5 / 55.9 / 91.7 ms | 0.00 % | 1,050 / 1,050 ms | 567 ms | 5 |
| 25K, in-cluster generator | [49736654882](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49736654882), [49996017511](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/49996017511), [50005650117](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50005650117), [50008710062](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50008710062) | | | | | | | | **no result**: generator evicted for memory, see below |
| **25K, distributed generator** | [50061518906](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50061518906) | 1,521 | 66,784 | 68.4 (hold 80.9) | 339 / 45,499 / 60,001 ms | **27.7 %** | 1,564 / 1,524 ms | 1,317 ms | 770 · **breaking point**, see "25K with the distributed generator" |
| 10K, 25K, 50K, distributed generator | [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) | | | | | | | | see "10K to 50K: where the cluster breaks" |
| 75K · 100K | | | | | | | | | **not run**: the cluster fails at 50K |

**What the cluster rows show.** From 1K to 10K (10x the load) the API p95 stays at 52-56 ms and p99 under 100 ms, with no failed request. The cluster's p95 is higher than the local one (13-17 ms) because every request crosses the ingress, TLS and the network instead of loopback. The first thing that moves is the browser: LCP p95 rises from 742 ms to 1,050 ms, and the browser's own request p95 from 366 to 567 ms. That is still inside the "good" LCP band (2.5 s). Dropped iterations (1, 3, 5) grow with the tier, which the plan reads as the generator pod (1.5 CPU limit) starting to fall behind, so the 10K row is valid with a caveat.

## 10K to 50K: where the cluster breaks (17 December)

Run [50068725427](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50068725427) planned 10K, 25K, 50K, 75K and 100K, one 18-minute slot each (ramp 300 s, hold 600 s), with the distributed generator: 4 GitHub-hosted runners, 8 Chromium visitors, all shards starting within 1 s of each other. A monitor job sampled the cluster every minute and probed production. **At 14:54-14:56 production failed three probes in a row, so the guard cancelled the run at 14:57**, 15 minutes into the 50K slot; the cleanup job put dev back as it was. The cancel cut the 50K raw files short, and the run's own merge failed on them; [#356](https://github.com/qwopop/Slot-Flow-Jazyl/pull/356) taught `aggregate.mjs` to keep what a cut-short file holds, and run [50084448968](https://github.com/qwopop/Slot-Flow-Jazyl/actions/runs/50084448968) (`load-test-aggregate.yml`) merged the run's artifacts again. The numbers below come from that merge.

| | 10K | 25K | 50K (partial) |
|---|---|---|---|
| Slot (UTC) | 14:06:33-14:22:33 | 14:24:33-14:40:33 | 14:42:33-14:57:26 (cancelled) |
| Requests | 27,386 | 68,031 | 114,806 |
| RPS hold / peak 60 s (plan) | 35.4 / 56.6 (34) | 90.6 / 156.7 (84.9) | 164.5 / 338.6 (169.8) |
| API p50 / p95 / p99 | 193 / 711 / 45,599 ms | 182 / 708 / 60,001 ms | 209 / 14,476 / 60,000 ms |
| p95 by persona: visitor / customer / owner / webhook | 0.7 / 0.3 / 13.2 / 35.1 s | 0.7 / 0.4 / 35.0 / 60.0 s | 16.7 / 3.9 / 22.4 / 39.2 s |
| Failed requests | **16.45 %**: 4,380 HTTP 500, 125 no response | **42.16 %**: 27,099 HTTP 500, 1,580 no response | **61.85 %**: 38,016 HTTP 500, 6 HTTP 502, 32,991 no response |
| Checks passed | 81.3 % | 52.3 % | 33.9 % |
| Chromium LCP p75 / p95, FCP p95, INP p95 | 1,044 / 1,160, 1,148, 40 ms | 1,004 / 1,128, 1,120, 24 ms | 1,032 / 1,244, 1,244, 24 ms |
| Dropped iterations | 81 | 269 | 1,719 |
| Web / worker replicas peak, pending pods | 3 / 1, 0 | 6 / 1, 3 | 6 / 1, 3 |
| Web CPU peak (all web pods) | 384 m | 801 m | 1,156 m |
| Prod probe worst | 1.65 s | 1.72 s | 15 s, **3 failed** |
| Generator runners: peak memory / load average | 2.7 GB of 16 GB / up to 4.8 on 4 vCPU, over the whole run | | |

**What happened, minute by minute (monitor samples).**

1. **10K.** The web HPA went from 2 to 3 pods at 14:13. The database's CPU climbed to 551 m and its connections to 8-12. At 14:18 one sample read 137 connections, at 14:19 it read 0, and at 14:20-14:21 the monitor's `kubectl exec` into the database pod failed (no answer), while k6 recorded 4,380 HTTP 500s over the tier. The pages and the visitor and customer paths stayed fast (p95 0.7 s and 0.3 s); the owner and webhook paths, which write to the database, did not (p95 13 s and 35 s).
2. **25K.** The HPA asked for 6 web pods at 14:32, but **3 stayed Pending**: the three nodes had no room and no node can be added. The database answered the monitor through the ramp (2-14 connections), then **in only 2 of the 12 samples from 14:29**, with its CPU at about 1 m. 42 % of requests failed; the webhook persona's p95 hit k6's 60 s timeout.
3. **50K.** The generator delivered the planned load (164.5 RPS in the hold against 169.8 planned). Web CPU peaked at 1,156 m across the pods that were running, and the database answered the monitor in 3 of 15 samples (9, 0 and 0 connections). The k6 logs show the ingress failing at the TCP level: `connect: connection refused` at the cluster's public address, `dial: i/o timeout`, `unexpected EOF`; 32,991 requests got no response at all. **Production shares that ingress and those nodes**: its probe took 5.0 s at 14:47 and 3.3 s at 14:53, then failed at 14:54, 14:55 and 14:56, and the guard stopped the run.

**Breaking point, stated plainly.** Measured from outside the cluster, **dev is already degraded at 10K** (16 % failed requests) and **fails at 50K, taking production with it**. With the generator inside the cluster (15 December) 10K had no failed request; the difference is not explained by this data. The candidates are that dev now runs a newer build than on 15 December, that the dev database holds the seeded test bots of every earlier run (nothing removes them), and that the in-cluster runs skipped the public load balancer. **75K and 100K were not run**: the cluster cannot serve 50K, so the higher tiers would only repeat a production outage.

**Is the generator the limit?** No. The four runners peaked at 2.7 GB of 16 GB, and delivered 97 % of the planned 50K arrival rate. Their load average reached 4.8 on 4 vCPU, so the 50K row is near the generator's own limit; a 75K run would need 6-8 shards.

## 25K with the distributed generator (17 December)

*The first distributed run, without cluster samples. Run 50068725427 (section above) repeated 25K with the samples and went on to 50K, where the cluster breaks.*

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

### Bottleneck 2: the dev database stops answering under load (found 17 Dec, not fixed)

**Evidence.** In run 50068725427 the monitor could not `kubectl exec` into the database pod at 14:20-14:21 (10K hold), in 10 of 12 samples from 14:29 (25K) and in 12 of 15 during 50K; its CPU fell to about 1 m while the API returned HTTP 500s, and the two personas that write to the database (owner, webhook) failed first. The configuration it ran with: one CloudNativePG instance with a **512 MiB memory limit**, `shared_buffers` 128 MB and `max_connections` 100, behind PgBouncer with `default_pool_size` 20 (`infra/k8s/platform/database/dev.yaml`). Whether the pod was OOM-killed, restarted or only too busy to answer is **not proven** by these samples; `kubectl -n slotflow-dev get pod slotflow-db-1` (RESTARTS) and its events for 14:15-14:57 UTC would show it.

**Proposed fix, not applied before the deadline.** Give the dev database the prod database's memory (or at least 1-2 GiB, with a matching request so the scheduler reserves it), raise PgBouncer's pool to match the web and worker replicas, remove the seeded load-test bots after each run, and re-run 10K and 25K from the same generator for the before/after.

### Bottleneck 3: no room to scale, and prod shares the blast radius (found 17 Dec, not fixed)

**Evidence.** At 25K and 50K the HPA asked for 6 web pods and 3 stayed Pending; the cluster autoscaler cannot add a node (6 vCPU quota, all used). At 50K the shared Traefik ingress refused connections and production's probe failed three times in a row.

**Proposed fix.** Separate prod from dev (its own node pool, or at least a `PriorityClass` and `ResourceQuota` so dev pods are evicted first), a quota raise or a larger node size, and rate limits that stay on for dev during a load test at a level that protects the ingress. The quota is outside the team's control on Azure for Students.

## Still to do (cluster)

- [x] 1K, 5K and 10K on dev with `.github/workflows/load-test.yml`, ramp 300 s and hold 600 s (section "Cluster runs on dev").
- [x] 25K on dev with the distributed generator (#344, run 50061518906): 27.7 % failed requests, no cluster samples (superseded by run 50068725427).
- [x] 10K, 25K and 50K on dev with the distributed generator and cluster samples (run 50068725427, merged by run 50084448968): **breaking point at 50K**, prod went down and the run was cancelled.
- [ ] 75K and 100K: not run, because the cluster fails at 50K (bottlenecks 2 and 3).
- [x] Cluster samples during the run: HPA replicas, Pending pods, DB connections and CPU, prod probe (section "10K to 50K").
- [ ] Root cause of the database failures (bottleneck 2): pod restarts and events for the run window.
- [ ] Grafana / OpenTelemetry screenshots for each run window (`obs.slotflow.kz`).
- [x] Pod replicas from the HPA and a cost estimate per tier (table "All 7 tiers at a glance").
- [x] Before/after for fix 1 in #42 (worker job slots), locally at 25K.
- [ ] A before/after on dev for bottlenecks 2 and 3, at 10K and 25K.
