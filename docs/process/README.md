# How work moves through the team

Every change starts as a labeled GitHub issue and ends as a merged pull request that says `Closes #<n>` (`CLAUDE.md`, rule 1). A change without a labeled issue does not count. Three roles handle an issue in a fixed order; a person or an agent can take any role, but never two roles on the same issue (whoever wrote the code does not give the QA verdict).

| Role | Does | Does not | Instructions |
|---|---|---|---|
| PM | Grooms the issue into the [task template](task-template.md): goal, checkable acceptance criteria, out of scope, constraints | Write code | [pm.md](pm.md) |
| Engineer | Implements one groomed issue on a branch, with tests, and opens the PR | Change the acceptance criteria, close the issue | [engineer.md](engineer.md) |
| QA | Checks every acceptance criterion against the running code and posts PASS or FAIL | Fix anything | [qa.md](qa.md) |

## Lifecycle

```mermaid
flowchart LR
  open[Issue opened, labeled] --> pm[PM grooms]
  pm --> eng[Engineer implements on a branch, opens PR]
  eng --> qa{QA verdict}
  qa -- FAIL, with the failing criteria --> eng
  qa -- PASS --> merge[PR merged with Closes #n: issue closes]
```

1. Pick an open issue. If no issue covers the work, open one first with labels for its type (`feature`, `bug`, `spec`, ...) and area (`infra`, `security`, `ai-agent`, ...). Work that fits an open issue is done under that issue.
2. **PM** grooms it. Do not skip this step: an issue without checkable criteria cannot get a QA verdict.
3. **Engineer** implements it on a branch (never on `main`), commits with `Refs #<n>` or `Closes #<n>`, opens the PR from [the template](../../.github/pull_request_template.md) and posts an **"Engineer: implemented"** comment on the issue: branch, PR, what changed, the commands run and their results.
4. **QA** posts **"QA: PASS"** or **"QA: FAIL"** on the issue, one line per acceptance criterion with the evidence.
5. On FAIL the engineer works from the QA comment and the cycle repeats from step 3.
6. On PASS the PR is merged (after CI is green and a review); `Closes #<n>` closes the issue. Nobody closes an issue by hand while a criterion is unchecked. A PR that is replaced by another is closed with a comment saying which one replaced it and why.

## The same flow, run by agents

The orchestrator (`orchestrator/`, [ORCHESTRATOR.md](../agents/ORCHESTRATOR.md)) runs this lifecycle as a graph: `intake` opens the labeled issue, `pm` writes the spec, `eng_review` checks it, `dev` implements in its own worktree, `qa` runs the CI gate and sends failures back to `dev`, `redteam` probes the change. Its prompts (`orchestrator/agents.ts`) give the agents the same roles in short form; when a rule here changes, check those prompts too.

## Traceability

- [commit-issue-map.md](commit-issue-map.md) links every commit on `main` whose subject has no issue number to its issue, or says that it has none.
- Commits: imperative subject, the reason in the body, `Refs #<n>` or `Closes #<n>`.
