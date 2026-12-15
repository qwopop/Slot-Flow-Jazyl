# Pre-submission audit (#80)

Run on 15 December 2026, about 17:30 UTC, against every branch on GitHub. Re-run before the last merge: the deadline is 17 December, 23:59, and the issue asks for the last merge before 22:00.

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
| Linked to a labeled issue | 52 of 54 |
| **Linked issue was deleted** | **#176** (refs #175), **#180** (refs #177): Terraform fixes for the Azure cluster. Both issues return "This issue was deleted", so by the course rule these two changes may not count. Fix: open a labeled `infra` issue for each change and edit the two PR descriptions to `Closes` it |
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
| `docs/infra/postmortem-01.md` | **missing** (#56, game day) |
| `presentation/`: deck PDF and the three summaries | present (#79, #78, #66, #58); rehearsal and real-run evidence still to add |

## Still to do before submitting

1. Replace the deleted issues behind PRs #176 and #180.
2. Game day and `docs/infra/postmortem-01.md` (#56).
3. Cluster load tiers 50K-100K (#55).
4. A real orchestrator run and a phone-to-dev run with screenshots (#61, #62).
5. Close the issues whose work is done but still open (#43, #44, #46, #48), after their owner ticks the criteria.
6. Re-run this audit after the last merge, then upload `github-link.txt` to Moodle.
