# Agent FinOps: dollars per shipped feature

Not estimated by hand. The orchestrator records tokens and cost of every agent call in each run (`orchestrator/runs/<id>/state.json`), and this file is produced from them:

```bash
npm run orchestrator -- finops > docs/agents/FINOPS.generated.md
```

A run counts as *shipped* once it produced a pull request. Failed, escalated and rejected runs still cost money, so their spend is in the total: the headline number is **total agent spend / shipped features**, the honest figure.

## Current figures

No real orchestrator run has been executed yet, so there is no measured value. Do not quote one. The command above prints `n/a` until the first run produces a PR.

## What the figure will mean

- Per-call cap: `--max-budget-usd` on each agent call; per-run cap: `ORCH_MAX_COST_USD` (default $5).
- QA retries are visible as their own column, so a feature that needed four dev attempts shows why it was expensive.
- Compare with the product's own per-conversation cost in `docs/product/unit-economics.md` (todo) to keep the two numbers apart: building a feature (agents) versus serving customers (LLM replies).
