# Load testing

Deliverables for the 1K -> 100K user simulation (`load-test` label). `GET /health` must not be used as a benchmark.

- Configurable simulator (user tier, ramp-up, arrival rate, weighted personas) combining real browser flows with protocol traffic — todo
- `REPORT.md`: all 7 tiers (1K, 5K, 10K, 25K, 50K, 75K, 100K) with VUs, RPS, p50/p95/p99, Web Vitals, error rate, DB load, replicas, cost, plus the bottleneck and tuning log — todo
