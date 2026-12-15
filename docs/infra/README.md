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

## Domain and DNS

The DNS for `slotflow.kz` is hosted at PS.kz, an accredited `.kz` registrar, with A records pointing at the AKS ingress (Traefik); the domain owner should confirm PS.kz is also the registrar of record. The zone is not on Cloudflare, so the Cloudflare resources in `infra/terraform/dns.tf` stay switched off (`cloudflare_zone_id` empty); see #53 for edge protection.

| Host | Serves | Checked 15 Dec, ~18:10 UTC |
|---|---|---|
| `slotflow.kz` | redirect | 301 to `https://app.slotflow.kz/` |
| `app.slotflow.kz` | production web app and dashboard | 200, security headers present |
| `api.slotflow.kz` | production API (`/api/...`) | `/api/ready` 200 |
| `dev.slotflow.kz` | dev environment, deployed on every merge to `main` | `/api/ready` 200 |
| `obs.slotflow.kz` | Grafana | 302 to `/login` |

**SPF, DKIM and DMARC: not needed for now.** SlotFlow sends no email from `slotflow.kz`. The email channel answers customers from the business's own mailbox over that business's SMTP server (`src/server/channels/email.ts`), so SPF/DKIM are the mailbox provider's records; alerts go to Telegram. If the platform ever sends mail as `@slotflow.kz` (sign-up links, reports), add SPF, DKIM and DMARC records at PS.kz first.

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
