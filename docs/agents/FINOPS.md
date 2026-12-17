# Agent FinOps: dollars per shipped feature

Not estimated by hand. The orchestrator records tokens and cost of every agent call in each run (`orchestrator/runs/<id>/state.json`), and this file is produced from them:

```bash
npm run orchestrator -- finops > docs/agents/FINOPS.generated.md
```

A run counts as *shipped* once it produced a pull request. Failed, escalated and rejected runs still cost money, so their spend is in the total: the headline number is **total agent spend / shipped features**, the honest figure.

## Current figures

Measured from the first four real runs on 17 December 2026 (headless Claude Code agents, full QA gate including the Playwright e2e suite, run in a Claude Code cloud container). Generated table: [`FINOPS.generated.md`](FINOPS.generated.md). Raw `state.json` and `trace.jsonl` of every run: [`runs/`](runs/).

| | |
|---|---|
| Runs | 4 (each one created its own labeled GitHub issue at intake) |
| Shipped (produced a PR) | 1: [#271](https://github.com/qwopop/Slot-Flow-Jazyl/pull/271) for #270, after 3 QA retry loops, all 8 checks green, red-team 4 low/medium findings |
| Escalated to a human | 3 (#267, #272, #274), all at `eng_review` after two spec rewrites; zero dev tokens spent on them |
| Total agent spend | **$8.30**, 6.26 M tokens (mostly cached context re-read by each call) |
| **$/feature** (total spend / shipped) | **$8.30** |
| Cost of the shipped run alone | $3.46 in 11.9 minutes |

**What the numbers say.** The architect node is the gate that stops most runs, and it stops them for real defects in the spec, not for style: #267 proposed a second "after hours" figure that would contradict the existing `night` analytics and put tenant data in a module served publicly; #272 had an acceptance criterion with a wrong expected value (p90 of 60 s and 300 s is 276 s, not 288 s) and ignored that Meta drops owner echo messages; both are in the runs' `review` field. An escalation costs about $1.50-1.70, a shipped feature about $3.50, so the escalated runs are 60 % of the spend. The next tuning step is to give `pm` one more rewrite or let `eng_review` patch small AC errors itself, then re-measure.

## What the figure will mean

- Per-call cap: `--max-budget-usd` on each agent call; per-run cap: `ORCH_MAX_COST_USD` (default $5).
- QA retries are visible as their own column, so a feature that needed four dev attempts shows why it was expensive.
- Compare with the product's own per-conversation cost in `docs/product/unit-economics.md` (todo) to keep the two numbers apart: building a feature (agents) versus serving customers (LLM replies).
