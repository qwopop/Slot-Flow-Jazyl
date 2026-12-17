# Agent harness

Deliverables for the AI-native workflow (`ai-agent` and `skills` labels).

| Item | Purpose | Status |
|---|---|---|
| `SKILLS_INVENTORY.md` | >= 10 GitHub skills: source URL, purpose, evidence of real use | done: 11 GitHub skills used with evidence (10 required), see the file |
| `../../.agents/skills/` | 2-3 custom `SKILL.md` skills for this product | five, each used with evidence: `ship-check`, `add-integration`, `add-channel` (#13, #167), `access-reviewer`, `incident-triage` (#208) |
| `RED_TEAM.md` | what the adversarial suite and the route access review attack, results and limits | done (#208) |
| `ORCHESTRATOR.md` + `../../orchestrator/` | intake -> PM -> architect -> dev -> QA -> dev deploy -> prod approval, phone (text + voice) trigger | built and tested (#23, #24); 4 real runs on 17 Dec: 1 PR (#271), 3 escalations, $8.30/feature ([FINOPS](FINOPS.md)) |
| run traces | stage timings, pass/fail, tokens and cost per run | written by every run to `orchestrator/runs/` (gitignored); none yet |
| `EVALS.md` | golden dataset, grounding checks, scripted + live modes | done (#18); live run pending a key |
| `FINOPS.md` | dollars per shipped feature | generator done (#23); no measured value yet |
