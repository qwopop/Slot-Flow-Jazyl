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
| `game-day-plan.md` | run sheet for the chaos game day: scenarios, commands, expected and actual timings, restore steps, postmortem template | plan written, not run yet (#56) |
| `postmortem-01.md` | blameless postmortem from a game-day drill | todo |
| `backup-restore-drill.md` | how backups work, the restore drill with timings and results, restoring for real | done (#50) |
| `finops.md` | idle vs. peak monthly cost (a model until deployed, #57) | done (#57) |
| `dashboards/` | export of the SlotFlow RED + USE dashboard (live copy: `infra/k8s/platform/observability/`) | done (#51) |

## TLS proof

Scan of `app.slotflow.kz` on 2026-12-15 15:29 UTC by Qualys SSL Labs: **A+** (certificate 100, protocol support 100, TLS 1.3, post-quantum key exchange, HSTS with long duration). Screenshot: [tls-proof.png](tls-proof.png).

Reproduce:

```bash
curl -s "https://api.ssllabs.com/api/v3/analyze?host=app.slotflow.kz&startNew=on&all=done"   # then poll without startNew until status READY
curl -sI http://app.slotflow.kz        # 308 to https
curl -sI https://app.slotflow.kz/en    # Strict-Transport-Security, CSP, X-Content-Type-Options, X-Frame-Options
curl -sI https://slotflow.kz           # 308 to https://app.slotflow.kz/
```

Certificates come from cert-manager (Let's Encrypt, `kubectl get certificate -n slotflow-prod`) and renew automatically.
