# Grafana dashboard screenshots

Captures of `slotflow-overview.json` (RED for the API, USE for the processes).

| Window | RED | USE | What it shows |
|---|---|---|---|
| 14:25–14:37, smoke | [red](01-smoke-red.png) | [use](01-smoke-use.png) | One API replica up; 6.8 req/s with 200/404/429, p95 31 ms, p99 38 ms; no worker metrics yet. |
| 15:35–16:32, load ramps | [red](02-load-peak-red.png) | [use](02-load-peak-use.png) | Five replicas; peak ~20 req/s on the Telegram webhook, 52.5 req/s total; 0 % 5xx; p95 226 ms, p99 443 ms; CPU peaks ~18 % per replica; scrape gap at ~16:05 (restart: FDs drop, RSS resets). |
| 21:12–21:28, steady | [red](03-steady-llm-fallback-red.png) | [use](03-steady-llm-fallback-use.png) | Six replicas; 48.6 req/s, 0 % 5xx, p95 67.5 ms, p99 448 ms; external provider panel shows LLM fallback calls 21:21–21:26 with no 5xx. |

Slowest route throughout is `api/telegram/webhook/` (p95 ≈ 500 ms), then the assistant chat route (≈ 240 ms). Memory stays flat near 100 MiB per replica.
