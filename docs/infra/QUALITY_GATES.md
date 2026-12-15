# Quality gates ("anti-slop")

What stops low-quality or unsafe code before it can merge. Every gate runs in CI and can be run locally.

| Gate | Tool | Command | Blocks on |
|---|---|---|---|
| Strict types | TypeScript `strict` | `npm run typecheck` | any type error |
| Lint, no `any` | ESLint (next + typescript) | `npm run lint` | any error |
| Complexity ceiling | ESLint `complexity` | `npm run lint` | a function above 15 branches in new code; 30 older files are frozen at their current level |
| Dead code | knip | `npm run knip` | unused files, exports, types or dependencies |
| Project security rules | Semgrep, rules in `.semgrep/` | `semgrep --config .semgrep --error src scripts` | `sql.unsafe`, `eval`, raw HTML, shell exec, MD5/SHA-1, disabled TLS checks, `Math.random` for secrets, secrets in logs |
| Secrets | gitleaks (full history) | CI job | any leak |
| SAST | CodeQL (security-and-quality) | Security workflow | any alert |
| Dependencies and misconfiguration | Trivy, `npm audit` | Security workflow | CRITICAL / high in production deps |
| Contract drift | OpenAPI + generated types + schema doc | `npm run api:check`, tests | spec, code, types or DATA_MODEL.md out of sync |
| Adversarial tests | `tests/redteam.test.ts` | `npm test` | IDOR, forged tokens/webhooks, injection, quota/limit races |
| Infrastructure as code | helm lint, kubeconform, terraform fmt/validate | `./infra/check.sh` (Infra checks workflow, on `infra/**` changes) | a chart that does not lint or render to valid Kubernetes 1.31 objects with any values file, an invalid platform manifest, unformatted or invalid Terraform, a lock file without Linux checksums |

## The complexity ratchet

New code may not exceed 15. Thirty files were already above that when the gate was introduced; refactoring them would risk changing behaviour, so each is frozen at its current worst function in `eslint-complexity-baseline.json`. They can get simpler but not worse. After a refactor run `npm run lint:baseline` to lower the numbers; the file must never be edited by hand to raise one.

Highest today: `llm/mock.ts` 75, `engine/reply.ts` 52, `engine/tools.ts` 47 (these are decision tables and the reply pipeline; splitting them is tracked as refactoring debt, not hidden).

## Semgrep

The public Semgrep rule registry is not reachable from every network, so the rules are project-local and the scan is fully offline and deterministic. Suppressions are targeted `nosemgrep: <rule> -- <reason>` comments on the exact line; there are six, each with its reason (trusted migration files, JSON-LD with `<` escaped, a dev-seed script, a non-security mock hash).
