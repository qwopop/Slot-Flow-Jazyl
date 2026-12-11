# Load testing

Deliverables for the 1K -> 100K user simulation (`load-test` label). `GET /health` must not be used as a benchmark.

- Configurable simulator (user tier, ramp-up, arrival rate, weighted personas) combining real browser flows with protocol traffic — todo
- `REPORT.md`: all 7 tiers (1K, 5K, 10K, 25K, 50K, 75K, 100K) with VUs, RPS, p50/p95/p99, Web Vitals, error rate, DB load, replicas, cost, plus the bottleneck and tuning log — todo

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
