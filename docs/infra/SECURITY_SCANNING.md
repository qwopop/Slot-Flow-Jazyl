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

## Reproduce locally

```bash
npm audit --omit=dev --audit-level=high
npx gitleaks git --redact -c .gitleaks.toml .   # or the gitleaks binary
```

The Trivy job installs a pinned release binary instead of a third-party Action (a first attempt pinned an Action tag that does not exist; the binary run is also what was verified locally: 0 vulnerabilities, 0 secrets, 0 misconfigurations on the lockfile).

Infrastructure on AWS (#178, ADR 0010): the Terraform state and database-backup buckets block all public access,
enforce encryption and versioning, and the backup bucket refuses plain HTTP. Nothing holds static AWS keys: GitHub
Actions assumes `slotflow-github-deploy` through OIDC (only `main` and the `production` environment), and pods use
IAM Roles for Service Accounts. The EKS API endpoint is public so GitHub-hosted runners can deploy; every call needs an
IAM identity with an EKS access entry, and CI's entry is limited to the `slotflow-dev` and `slotflow-prod`
namespaces. `api_public_cidrs` narrows it to fixed IPs if CI moves to self-hosted runners. For that reason Trivy's AWS-0040/AWS-0041 (public
endpoint) and AWS-0104 (node egress, needed to pull images and call LLM, Telegram and Meta APIs) are suppressed inline
on the `module "eks"` block in `infra/terraform/main.tf`. AWS-0132 (S3 encrypted with an AWS-managed rather than a
customer-managed KMS key) is HIGH and reported, not blocking; a KMS key would add cost without changing who can read.
The deploy workflow scans both images with the same pinned Trivy binary and blocks on fixable CRITICAL CVEs.
