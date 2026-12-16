# Security scanning

What runs automatically, and how to read it. Tracked in issue #2 (`security`, `ci` labels).

| Check | Where | Blocks the build when | What it covers |
|---|---|---|---|
| gitleaks | `ci.yml` job `secrets` | any secret in the full git history (allowlist: `.gitleaks.toml`) | keys, tokens, private keys |
| `npm audit` | `ci.yml` job `check` | a **high** or **critical** advisory in production dependencies | npm packages we ship |
| CodeQL | `security.yml` job `codeql` | never blocks; results appear under *Security → Code scanning* (queries: security-and-quality) | injection, XSS, SSRF, unsafe patterns in `src/` |
| Trivy fs (v0.77.0, pinned binary) | `security.yml` job `trivy` | a **critical** vulnerability, secret or misconfiguration (HIGH is reported only) | lockfile, config files, IaC when it exists |
| Image scan | added with the Dockerfile (infra work) | critical CVEs in the built image | base image + OS packages |

Dependabot *version updates* are deliberately off: they open pull requests without a linked issue, which breaks the "every change goes through a tagged issue" rule. Turn on **Dependabot alerts** and **security updates** in the repo settings instead and handle each one through an issue.

## Accepted findings

`npm audit` reports 3 *moderate* advisories, all through `node-html-parser` -> `css-select` -> `css-what` ("accepts and re-emits raw CSS structural delimiters in selectors"). The package is used only in `src/server/knowledge/extract.ts` to read pages the owner adds to the knowledge base, with **fixed selector strings in our own code** (`script,style,...`, `h1,h2,...`). User-supplied selectors never reach it, so the advisory is not exploitable here. The only "fix" npm offers is a downgrade to `node-html-parser@2.2.1` (an old major version), which is worse. Re-check when a patched `css-what` is released.

CodeQL `js/indirect-command-line-injection` (code scanning alert 9, PR #222, dismissed as *won't fix*) on `orchestrator/deploy.ts`: the phone bot's optional dev deploy hook runs `sh -c "$ORCH_DEV_DEPLOY_COMMAND"`. That variable is set by whoever runs the bot, in the server's own environment; no Telegram message, issue text or agent output reaches it. The run's branch, issue number and run id go to the command as environment variables (`ORCH_BRANCH`, `ORCH_ISSUE`, `ORCH_RUN_ID`), never spliced into the command string, so a crafted branch name or title cannot change what runs (tested in `tests/orchestrator.test.ts`, "dev deploy hook"). Anyone who can set the variable can already run commands on that machine. Re-check if the command ever comes from anywhere but the server environment.

## Reproduce locally

```bash
npm audit --omit=dev --audit-level=high
npx gitleaks git --redact -c .gitleaks.toml .   # or the gitleaks binary
```

The Trivy job installs a pinned release binary instead of a third-party Action (a first attempt pinned an Action tag that does not exist; the binary run is also what was verified locally: 0 vulnerabilities, 0 secrets, 0 misconfigurations on the lockfile).

Trivy `AZU-0012` on `infra/terraform/bootstrap/main.tf` (Terraform state storage account reachable from any network) is
suppressed inline with `#trivy:ignore:AZU-0012`. GitHub-hosted runners have changing IPs and run `terraform plan`
against this state, so an IP allow-list would either break CI or have to be opened per run. The account is
identity-only instead: shared keys are disabled (`shared_access_key_enabled = false`), the backend uses Entra ID
(`use_azuread_auth = true`), and only the admin who ran the bootstrap and the two GitHub OIDC identities hold a
data-plane role on it (read-only for the pull-request `plan` identity). The other storage account (database backups), Key Vault and the AKS API server deny the public internet
and allow only `admin_ip_ranges` plus the AKS subnet.
