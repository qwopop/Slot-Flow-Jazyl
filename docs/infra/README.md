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
| `game-day-plan.md` | run sheet for the game-day scenarios still to run: the phone alert with the On-Call packet, and an AI provider outage | plan written, not run yet (#56; the alert scenario needs #52) |
| `postmortem-01.md` | blameless postmortem from a game-day drill | done (#56): prod game day; a database failover took the site down for 33 s, fixed in #199 |
| `postmortem-dev-disk-full.md` | blameless postmortem of a real incident: the dev database filled its WAL disk (#240) | done |
| `backup-restore-drill.md` | how backups work, the restore drill with timings and results, restoring for real | done (#50) |
| `finops.md` | idle vs. peak monthly cost (a model until deployed, #57) | done (#57) |
| `dashboards/` | export of the SlotFlow RED + USE dashboard (live copy: `infra/k8s/platform/observability/`) | done (#51) |

## Domain and DNS

`slotflow.kz` is registered at PS.kz, an accredited `.kz` registrar (confirmed by the domain owner on 16 Dec 2026, #43). Its DNS is hosted there too, with A records pointing at the AKS ingress (Traefik). The zone is not on Cloudflare, so the Cloudflare resources in `infra/terraform/dns.tf` stay switched off (`cloudflare_zone_id` empty); see #53 for edge protection.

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

## Rate limit check (#214)

Run on 2026-12-15 from one laptop (one public IP) against production, 300 requests with 100 in parallel, within the limit of a few hundred set in the issue:

```bash
curl -s --parallel --parallel-max 100 -o /dev/null -w "%{http_code}\n" "https://api.slotflow.kz/api/ready?n=[1-300]" | sort | uniq -c
```

| Status | Requests |
|---|---|
| 200 | 68 |
| **429** | **230** |
| 503 | 2 |

The `ratelimit-api` middleware (10 requests per second per source IP, burst 30, `infra/helm/slotflow/values.yaml`) works: once the burst was spent, most requests were refused with 429. The earlier run that saw no 429 came from a cloud session behind an egress proxy, which spreads requests over many source IPs; per-IP limiting cannot trip there, so it is not a defect. Two of the 300 requests returned 503 under 100 parallel connections; this was not investigated further and is not claimed to be explained.
