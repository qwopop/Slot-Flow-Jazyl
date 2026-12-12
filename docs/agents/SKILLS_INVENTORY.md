# Skills inventory

Requirement: at least 10 open-source `SKILL.md` skills from GitHub, installed and actually used, each with evidence (a PR, a log, a generated artifact). **Status: not done.** No GitHub skill has been installed in this repository yet, and this file must not list one until it has been used. Listing skills without evidence would be exactly what the requirement forbids.

## Custom skills (ours, in `.agents/skills/`)

| Skill | Purpose | Evidence of use |
|---|---|---|
| `ship-check` | One command that runs the whole CI gate before a PR (7 steps) | Used before every commit since #13; its output is the "All 7 steps passed" line in the work log |
| `add-integration` | Checklist for a new integration following the repo's pattern | Used to build the Airtable integration (#99); the run found gaps in the skill (idempotent calls, a credentials check before saving, the data-model `PURPOSES` step, the separate i18n `errors` block, runtime fixtures), now fixed in its text |
| `add-channel` | Checklist for a new messenger channel | Used to build the Viber channel (#97); the run found five gaps in the skill, now fixed in its text (migration for the type constraint, four label maps, 409 check, i18n error codes, test and lint pitfalls) |

## GitHub skills to install and use (the team owns this)

Sources named in the course brief are real and a good start. A skill goes in the table below **only after** it was run on this repo and produced something you can link.

| Candidate | Source | Intended use here | Status |
|---|---|---|---|
| gstack skill suite (office hours, CEO / design / eng review) | https://github.com/garrytan/gstack | Part 1 validation outputs in `docs/product/` | not installed |
| xk6-subcommand-agent (k6 browser load flows) | https://github.com/grafana/xk6-subcommand-agent | Load simulation, belongs to the deployment work | not installed |
| artillery-engine-playwright | https://github.com/artilleryio/artillery-engine-playwright | Load simulation alternative | not installed |
| Playwright / browser QA skill | search GitHub for a `SKILL.md` for Playwright | E2E tests | not chosen |
| OWASP / security audit skill | search GitHub | Complements `tests/redteam.test.ts` and Semgrep | not chosen |
| OpenAPI / Next.js skill | search GitHub | Contract and App Router review | not chosen |
| Kubernetes / Terraform / OpenTelemetry skills | search GitHub | Infra part (deployment work) | not chosen |

## How to add one (so the evidence is real)

1. Install it under `.agents/skills/<name>/` (keep its licence file) in a branch tied to a labeled issue (`skills`).
2. Use it on a real task of this repo; keep the output (generated doc, review comments, test file).
3. Add a row to the table with the source URL, what it was used for, and the PR or file that proves it.
