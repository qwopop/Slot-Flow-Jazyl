# Skills inventory

Requirement: at least 10 open-source `SKILL.md` skills from GitHub, installed and actually used, each with evidence (a PR, a log, a generated artifact). **Status: 12 (10 required) done** (see below). A skill is listed only after it was used on a real task with an output you can open; listing skills without evidence would be exactly what the requirement forbids.

## Custom skills (ours, in `.agents/skills/`)

| Skill | Purpose | Evidence of use |
|---|---|---|
| `ship-check` | One command that runs the whole CI gate before a PR (7 steps) | Used before every commit since #13; its output is the "All 7 steps passed" line in the work log |
| `add-integration` | Checklist for a new integration following the repo's pattern | Used to build the Airtable integration (#99); the run found gaps in the skill (idempotent calls, a credentials check before saving, the data-model `PURPOSES` step, the separate i18n `errors` block, runtime fixtures), now fixed in its text. Helper script `scripts/check-integration.mjs` checks the 15 wiring points and exits 1 until none is missing ([evidence](skill-evidence/custom-skill-scripts.md), #167) |
| `add-channel` | Checklist for a new messenger channel | Used to build the Viber channel (#97); the run found five gaps in the skill, now fixed in its text (migration for the type constraint, four label maps, 409 check, i18n error codes, test and lint pitfalls). Helper script `scripts/check-channel.mjs` checks the 10 wiring points the same way ([evidence](skill-evidence/custom-skill-scripts.md), #167) |
| `access-reviewer` | Maps every API handler to its guard (owner token, webhook secret or signature, captcha, token in the URL) or a reasoned public entry; fails on anything else | Reviewed all 30 handlers of `src/app/api` and followed each guard into the code it calls; no hole found, two observations recorded ([evidence](skill-evidence/access-reviewer-routes.md), [red-team report](RED_TEAM.md), #208). Script tested in `tests/skill-scripts.test.ts` |
| `incident-triage` | Builds a triage worksheet for any alert from the alert rule and its runbook section; `--check` proves every alert's runbook link resolves | Tabletop drill on `SlotflowQueueBacklog`, labelled as a drill: each runbook step checked against the code and chart; found that the kill-switch step has no command for the cluster ([evidence](skill-evidence/incident-triage-drill.md), #208). Script tested in `tests/skill-scripts.test.ts` |

## GitHub skills installed and used

Installed under `.agents/skills/<name>/` with the upstream licence and used on this repository's own work. Each row names the output that proves the use. Superpowers source: https://github.com/obra/superpowers (MIT, commit `522986d`, Dec 2026); the skills were read in full before installing. Upstream files that are not Markdown or shell (a `.ts` example) were not copied.

| Skill | Source | Used for | Evidence |
|---|---|---|---|
| `requesting-code-review` | https://github.com/obra/superpowers/tree/main/skills/requesting-code-review | Review of the merged Viber channel and Airtable integration; found two real defects | [`skill-evidence/code-review-viber-airtable.md`](skill-evidence/code-review-viber-airtable.md), issue #101. Run by the code's author, not a fresh subagent (stated in the file) |
| `receiving-code-review` | https://github.com/obra/superpowers/tree/main/skills/receiving-code-review | Each review item verified against the code before acting; one pushed back as a documented limit | "Response" table in the same file |
| `systematic-debugging` | https://github.com/obra/superpowers/tree/main/skills/systematic-debugging | Root cause of the lost Viber message and the broken reconnect | [`skill-evidence/debugging-viber-message-token.md`](skill-evidence/debugging-viber-message-token.md) |
| `test-driven-development` | https://github.com/obra/superpowers/tree/main/skills/test-driven-development | Both defects: failing test first, quoted failure, minimal fix | `tests/viber.test.ts` (#101), red output in the debugging record |
| `verification-before-completion` | https://github.com/obra/superpowers/tree/main/skills/verification-before-completion | Fresh commands before claiming the fix works; what was not verified is listed | [`skill-evidence/verification-before-completion-pr-101.md`](skill-evidence/verification-before-completion-pr-101.md) |
| `writing-plans` | https://github.com/obra/superpowers/tree/main/skills/writing-plans | Plan for the real load-tier runs (#55) | [`docs/superpowers/plans/2026-12-12-load-tier-runs.md`](../superpowers/plans/2026-12-12-load-tier-runs.md) |
| `webapp-testing` | https://github.com/anthropics/skills/tree/main/skills/webapp-testing (Apache-2.0, commit `c82f95b`) | Drove the new Viber and Airtable panels in Chromium; found a wrong error message (#103) | [`skill-evidence/webapp-testing-panels.md`](skill-evidence/webapp-testing-panels.md), screenshots and script beside it |
| `mcp-builder` | https://github.com/anthropics/skills/tree/main/skills/mcp-builder (Apache-2.0, commit `c82f95b`) | Reviewed the MCP server against its best practices; titles, annotations and paging added (#104) | [`skill-evidence/mcp-builder-review.md`](skill-evidence/mcp-builder-review.md), `tests/mcp-api.test.ts` |
| `frontend-design` | https://github.com/anthropics/skills/tree/main/skills/frontend-design (Apache-2.0, commit `c82f95b`) | Reviewed the pricing fake door at phone width against its quality floor; focus and state fixes (#106) | [`skill-evidence/frontend-design-pricing.md`](skill-evidence/frontend-design-pricing.md), before / after screenshots, e2e test |
| `skill-creator` | https://github.com/anthropics/skills/tree/main/skills/skill-creator (Apache-2.0, commit `c82f95b`) | Validated all 13 skills; measured how often an agent picks `add-channel` on its own (1 of 12 runs, 2 of 12 after a rewrite) (#108) | [`skill-evidence/skill-creator-triggering.md`](skill-evidence/skill-creator-triggering.md), eval set and raw results |
| `design-taste-frontend` | https://github.com/Leonxlnx/taste-skill/tree/main/skills/taste-skill (MIT; the copy installed on the author's machine, older than upstream `952435f`; exact commit not identified) | Redesigned the landing page: audit first, then the hero, section layouts, type and copy (#254) | [`skill-evidence/design-taste-landing.md`](skill-evidence/design-taste-landing.md), before / after screenshots |

## gstack (installed with its own setup, not under `.agents/skills/`)

gstack is a suite with compiled helpers, so it is installed the way its README says (`~/.claude/skills/gstack` plus `./setup`), and the repo carries its team-mode section in `CLAUDE.md` instead of a vendored copy. Install record and doctor output: [`skill-evidence/gstack-install.md`](skill-evidence/gstack-install.md) (#67).

| Skill | Source | Used for | Evidence |
|---|---|---|---|
| gstack `/office-hours`, `/plan-ceo-review`, `/plan-design-review`, `/plan-eng-review` | https://github.com/garrytan/gstack (MIT; installed at commit `00a8d7d`, v1.111.7.0) | Pressure-tested the wedge with the team's 18 interviews; the buyer moved from owner to agency (#67, #68) | [`docs/product/office-hours.md`](../product/office-hours.md), [`ceo-review.md`](../product/ceo-review.md), [`design-review.md`](../product/design-review.md), [`eng-review.md`](../product/eng-review.md). These runs (15 Dec) came before the install, from a clone at `f0b7675` without its helpers; the install record says so |

**Count: 12 (10 required).** Not counted, and not claimed: the candidates below are for further use:

| Candidate | Source | Intended use here |
|---|---|---|
| Security review skill | https://github.com/trailofbits/skills | Review of the webhook and credential code paths, complementing `tests/redteam.test.ts` |
| xk6-subcommand-agent | https://github.com/grafana/xk6-subcommand-agent | k6 browser flows for the load simulation |

## How to add one (so the evidence is real)

1. Install it under `.agents/skills/<name>/` (keep its licence file) in a branch tied to a labeled issue (`skills`).
2. Use it on a real task of this repo; keep the output (generated doc, review comments, test file).
3. Add a row to the table with the source URL, what it was used for, and the PR or file that proves it.
