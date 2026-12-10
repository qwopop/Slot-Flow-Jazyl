# Agent harness

Deliverables for the AI-native workflow (`ai-agent` and `skills` labels).

| Item | Purpose | Status |
|---|---|---|
| `SKILLS_INVENTORY.md` | >= 10 GitHub skills: source URL, purpose, evidence of real use | todo |
| `../../.agents/skills/` | 2-3 custom `SKILL.md` skills for this product | todo |
| orchestrator + graph diagram | issue -> PM -> engineer -> QA (FAIL loops back) -> PR; see `process.md` | started |
| run traces | stage timings, pass/fail, tokens and cost per run | todo |
| `FINOPS.md` | dollars per shipped feature | todo |

## Team and process (spec-driven, loop and graph engineering)

| File | Purpose |
|---|---|
| `process.md` | roles, orchestrator, lifecycle and rules |
| `task-template.md` | the four-section groomed task: Goal, Acceptance criteria, Out of scope, Constraints |
| `team/pm.md` | grooms an issue, writes no code |
| `team/software-engineer.md` | implements one groomed task, does not close it |
| `team/qa-engineer.md` | verifies against the criteria, posts PASS or FAIL |
| `testing-guidelines.md` | read before writing tests |
| `design-system.md` | read before touching the UI |
