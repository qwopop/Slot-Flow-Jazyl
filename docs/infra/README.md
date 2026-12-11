# Infrastructure docs

Deliverables for Part 3 (`infra`, `observability` and `security` labels). Terraform / Helm live in `/infra`.

| File | Purpose | Status |
|---|---|---|
| `SECURITY_SCANNING.md` | what is scanned in CI and accepted findings | done (#2) |
| `QUALITY_GATES.md` | lint, complexity ratchet, dead code, Semgrep, secrets, SAST | done (#17) |
| `E2E.md` | Playwright browser end-to-end suite and how to run it | done (#29) |
| `RUNBOOKS.md` | top 5 failure modes | todo |
| `postmortem-01.md` | blameless postmortem from a game-day drill | todo |
| `backup-restore-drill.md` | proof that a restore works | todo |
| `finops.md` | idle vs. peak monthly cost | todo |
| dashboards / alerts | RED + USE dashboards, SLO alert rules | todo |
