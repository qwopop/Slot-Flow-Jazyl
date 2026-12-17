# Pre-submission audit (#80)

First run on 15 December 2026, about 17:30 UTC; **re-run on 16 December, 04:30 UTC** against `main` at `a9e5340` and every branch on GitHub (the re-run section at the end). Re-run before the last merge: the deadline is 17 December, 23:59, and the issue asks for the last merge before 22:00.

## Secrets and env files

| Check | Result | How |
|---|---|---|
| gitleaks over the full history, project config | **clean**: no leaks in 169 commits on all branches | `gitleaks git --redact --no-banner -c .gitleaks.toml --log-opts="--all" .` (v8.21.2, the version CI pins) |
| gitleaks over the full history, default rules only (no allowlist) | **clean** | same command without `-c` |
| `.env` files ever committed | **none**: only `.env.example` was ever added | `git log --all --name-only --diff-filter=A \| grep -E '(^\|/)\.env'` |
| Local secrets kept out | `load-test/.tenants*.json` and `load-test/results-*.json` are git-ignored, and `.dockerignore` keeps them out of images | `git check-ignore -v` |

## Issues and pull requests

54 merged PRs checked for a `Closes` / `Fixes` / `Refs #n` link to an issue that has at least one label.

| Result | PRs |
|---|---|
| Linked to a labeled issue | 54 of 54 after the relink below |
| Linked issue was deleted, **now relinked** | **#176** (deleted #175, now `Closes #210`) and **#180** (deleted #177, now `Closes #211`). #210 and #211 are labeled `infra`, record the original goal and evidence, and are closed as done |
| `Refs` only, no `Closes` | #194 (load tiers; #55 stays open on purpose until the cluster tiers run) |

## Repository and README

| Check | Result |
|---|---|
| Repository public | **yes** (`visibility: public`) |
| README: live prod and dev URLs | **fixed in this audit**: production `https://app.slotflow.kz` (deployed through the approval gate on 15 Dec, 15:44 UTC), dev `https://dev.slotflow.kz`, Grafana `https://obs.slotflow.kz`. The README still said "production not deployed yet" and "no real interviews" |
| README: architecture diagram and quickstart | present ("How it fits together", "Run locally") |
| `github-link.txt` uploaded to Moodle as a file, not pasted in a comment | **team to do** |

## Deliverables checklist (from the requirements)

| Item | Status |
|---|---|
| `README.md`, `AGENTS.md` / `CLAUDE.md` | present |
| `docs/product/`: gstack outputs, Mom Test script / log / synthesis, validation proof, unit economics, `CHANGELOG.md` | present. Open: fake-door numbers (#74), 0 of 3 ship cycles (#77), unit economics still a model (#76) |
| `docs/specs/`: PRD, architecture, data model, `openapi.yaml`, `docs/adr/` | present |
| `docs/agents/`: skills inventory (11 GitHub skills), 3 custom skills in `.agents/skills/`, orchestrator graph, FinOps | present. Open: real run traces and `$/feature` (#61) |
| `docs/load-testing/`: simulator and `REPORT.md` for 7 tiers | simulator present; report has 1K-25K. **Open: 50K-100K and the cluster runs (#55), bottleneck fixes (#42)** |
| `infra/` and `docs/infra/`: Terraform, Helm, dashboards, TLS proof, backup drill, runbooks, FinOps | present |
| `docs/infra/postmortem-01.md` | present since #218 (prod scenarios); phone-alert and AI-outage scenarios still open ([run sheet](infra/game-day-plan.md), #56) |
| `presentation/`: deck PDF and the three summaries | present (#79, #78, #66, #58); rehearsal and real-run evidence still to add |

## Still to do before submitting

1. ~~Game day and `docs/infra/postmortem-01.md`~~ done for prod (#218); the phone-alert and AI-outage scenarios on dev remain (#56, needs #52).
2. Cluster load tiers 50K-100K (#55).
3. A real orchestrator run and a phone-to-dev run with screenshots (#61, #62).
4. Close the issues whose work is done but still open (#43, #44, #46, #48), after their owner ticks the criteria.
5. Re-run this audit after the last merge, then upload `github-link.txt` to Moodle.

## Re-run on 16 December, 04:30 UTC

| Check | Result | How |
|---|---|---|
| gitleaks, project config | **clean**: 187 commits (every non-merge commit on all branches) | same command as above, v8.21.2 |
| gitleaks, default rules only | **clean** | same, without `-c` |
| `.env` files ever committed | **none**: only `.env.example` | same `git log` check |
| Merged PRs linked to a labeled issue | **64 of 64** | GitHub API, every closed PR with `merged_at` |
| Merged PRs with `Refs` only, no `Closes` | #194 (#55), #205 (#69, #74, #78, #66), #218 and #220 (#56): on purpose, their issues stay open until the remaining work is done | same |
| Repository public | **yes** | `gh api repos/qwopop/slot-flow-jazyl` |
| Broken relative links in Markdown | **0** | a script over every tracked `.md` file |
| Latest dev deploy | the push deploy of #224 (15 Dec, 18:49 UTC) **failed at `azure/login`** ("JSON is invalid"). Azure login worked again in the load-test runs at 19:46 and 20:13 UTC. The only deploy-relevant change since the last good deploy (`a4c7d07`) is the load generator's CPU request in `values.yaml`, which dev does not use, so dev runs the same app as `main`. Re-running the deploy is the deployment owner's call | GitHub Actions run 49619503482 |
| Live URLs answer | **not checked from here**: this session's network does not allow `slotflow.kz` hosts | |

Fixed in this re-run: the README, `presentation/infra-info.md` and `presentation/README.md` still said the game day was not done; they now point to postmortem 01 and to what remains.

Still open, unchanged: cluster load tiers 50K-100K (#55), a real orchestrator run and phone-to-dev (#61, #62), phone alerts (#52), the last merge before 17 December, 22:00, and uploading `github-link.txt` to Moodle (team). Slide 10 of the deck still lists the game-day postmortem as future work; whoever rebuilds the PDF should change it to the phone-alert drill.

## Final re-run on 17 December, 07:40 UTC

| Check | Result | How |
|---|---|---|
| gitleaks, project config | **clean**: 195 commits on all branches | gitleaks v8.21.2, same command as above |
| gitleaks, default rules only | **clean** | same, without `-c` |
| `.env` files ever committed | **none**: only `.env.example` | same `git log` check |
| Issues without a label | **0 of 146** | GitHub API, every issue |
| Merged PRs linked to a labeled issue | **91 of 91** after one relink: issue #254 had been deleted after PRs #255 and #256 merged (landing redesign). Replaced by #275 (labeled `feature`, `product`, closed as done); both PR descriptions now say `Closes` / `Refs #275` | GitHub API, every closed PR with `merged_at` |
| Local test run | 45 files, **459 tests passed**; `npm run e2e:gate` **28 passed** | Postgres 16 + pgvector in a cloud container |

**Done today:** load-test workflow retries transient AKS errors (#265, PR #266) and prints the generator log (#268); the 1K, 5K and 10K cluster runs are in `REPORT.md` (#55); four real orchestrator runs with traces and the measured **$8.30 per shipped feature** (#61; PR #271 from the orchestrator awaits human approval); deck slides 9 and 10 updated and the PDF rebuilt (#79).

**Not done, and recorded as not done where it is claimed:** cluster tiers 25K-100K (25K failed four times: the generator pod is evicted for memory, no node can be added under the 6 vCPU quota; see `docs/load-testing/REPORT.md`), phone-to-dev and phone alerts (#62, #52, need the team's Telegram bot and phone), feedback-to-ship cycles 2-3 (#77), 20 external users (#75), outreach and concierge pilot (#73, #72), Cloudflare WAF (#53), Terraform plan variables (#44), branch protection (#31). Uploading `github-link.txt` to Moodle is the team's.

## Re-run on 17 December, 12:40 UTC (#341)

After the merges of 17 December (PRs #295, #327, #330-#334), against `main` at `b73c972`.

| Check | Result | How |
|---|---|---|
| gitleaks, project config | **clean**: 338 commits on all branches | gitleaks v8.21.2, same command as above |
| gitleaks, default rules only | **clean** | same, without `-c` |
| `.env` files ever committed | **none**: only `.env.example` | same `git log` check |
| Issues without a label | **0 of 162** after labeling #106 (`feature`, `product`, `accessibility`) | GitHub API, every issue |
| Merged PRs linked to a labeled issue | **106 of 106** after the relinks below; 7 were unlinked before | GitHub API, every closed PR with `merged_at` |
| Local test run | 51 files, **503 tests passed**; Playwright **35 passed** (with #294 and #336) | Postgres 16 + pgvector in a cloud container |

**Relinked.** PRs #295, #327 and #334 closed 32 issues (#289-#325) that were deleted after the merge; GitHub answers 410 for each. New labeled issues record what they delivered and are closed as done: #337 (PR #295), #338 (PR #327), #339 (PR #334). PR #330 had no issue reference and now closes #340. PRs #331 and #332 now say `Refs #52`, and #333 says `Refs #56`; those issues already named them. Each PR description keeps its original text, with the link added at the end. **Do not delete issues** that a PR links to: the deleted issues are why this happened twice (#175, #177, #254 earlier).

**Closed as superseded or duplicate.** #267 (shipped as #270 in PR #271), #272 and #274 (shipped as #280 and #281 in PR #282), and #286 and #287 (duplicates of #294; the same phone message was sent three times).

**Fixed in this re-run.** The "Back to top" footer link (#294), which three phone-triggered runs had asked for and none had shipped, and a flaky E2E assertion that also matched the Next.js route announcer's `role="alert"` (#336).

**Still open, unchanged:** PR #326 (#299, green, waiting for the human approval gate), cluster tiers 25K-100K (#276), phone alerts and the phone-alert game-day scenario (#52, #56), outreach, concierge pilot, external users, real unit economics and feedback cycles 2-3 (#72, #73, #75, #76, #77), Cloudflare WAF (#53), Terraform plan variables (#44), branch protection (#31). Uploading `github-link.txt` to Moodle is the team's.
