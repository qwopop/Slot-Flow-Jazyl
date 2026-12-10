# Agent harness

Deliverables for the AI-native workflow (`ai-agent` and `skills` labels).

| Item | Purpose | Status |
|---|---|---|
| `SKILLS_INVENTORY.md` | >= 10 GitHub skills: source URL, purpose, evidence of real use | started (#26): custom skills listed; no GitHub skill installed yet, so none claimed |
| `../../.agents/skills/` | 2-3 custom `SKILL.md` skills for this product | written (#13): `ship-check`, `add-integration`, `add-channel`; no usage evidence yet |
| `ORCHESTRATOR.md` + `../../orchestrator/` | intake -> PM -> architect -> dev -> QA -> dev deploy -> prod approval, phone (text + voice) trigger | built and tested (#23, #24); no real run yet |
| run traces | stage timings, pass/fail, tokens and cost per run | written by every run to `orchestrator/runs/` (gitignored); none yet |
| `EVALS.md` | golden dataset, grounding checks, scripted + live modes | done (#18); live run pending a key |
| `FINOPS.md` | dollars per shipped feature | generator done (#23); no measured value yet |
