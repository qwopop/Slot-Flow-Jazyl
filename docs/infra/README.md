# Infrastructure docs

Deliverables for Part 3 (`infra`, `observability` and `security` labels). Terraform / Helm live in `/infra`.

| File | Purpose | Status |
|---|---|---|
| `SECURITY_SCANNING.md` | what is scanned in CI and accepted findings | done (#2) |
| `QUALITY_GATES.md` | lint, complexity ratchet, dead code, Semgrep, secrets, SAST | done (#17) |
| `E2E.md` | Playwright browser end-to-end suite and how to run it | done (#29) |
| `RUNBOOKS.md` | one section per alert, rollback, secret rotation, stopping the cluster | done (#52, #56 in progress) |
| `SLO.md` | service level objectives and the alerts built on them | done (#52) |
| `oncall-responder.md` | AI On-Call Responder: read-only diagnosis packet attached to phone alerts | built and tested (#63); live demo at the game day (#56) |
| `logging.md` | log and trace fields, redaction, retention | done (#35) |
| `postmortem-01.md` | blameless postmortem from a game-day drill | todo |
| `backup-restore-drill.md` | how backups work, the restore drill with timings and results, restoring for real | done (#50) |
| `finops.md` | idle vs. peak monthly cost (a model until deployed, #57) | done (#57) |
| `dashboards/` | export of the SlotFlow RED + USE dashboard (live copy: `infra/k8s/platform/observability/`) | done (#51) |
