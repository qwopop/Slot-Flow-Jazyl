# How work is organized

SlotFlow is built by a small team of agents driven from GitHub Issues. This extends the rules in `CLAUDE.md` (issue first, branch + PR with `Closes #<n>`, no secrets, tests prove it).

- Tasks are GitHub Issues, one at a time. The Issues are the only backlog
- Read the acceptance criteria before starting and before closing
- Commit regularly, on a branch, never on `main`
- Teach the documents: when a human corrects an agent, update the relevant document in `docs/agents/` (commit the current work first)

## Roles

- PM - grooms a task before anyone implements it, follows `docs/agents/team/pm.md`
- Engineer - implements one groomed task, follows `docs/agents/team/software-engineer.md`
- QA - checks the result against the acceptance criteria, follows `docs/agents/team/qa-engineer.md`

A groomed task uses `docs/agents/task-template.md`: Goal, Acceptance criteria, Out of scope, Constraints.

## Orchestrator

The main session is the orchestrator. It launches the PM, the engineer and QA as subagents, each in a fresh context. It does not groom, implement or test itself.

```mermaid
flowchart LR
  I[Open issue] --> PM[PM grooms]
  PM --> ENG[Engineer implements]
  ENG --> QA[QA verifies]
  QA -- FAIL + comment --> ENG
  QA -- PASS --> DONE[PR with Closes #n, close issue]
```

## Lifecycle

1. Pick the next open issue from the backlog
2. PM grooms it
3. Engineer implements it on a branch
4. QA verifies it
5. On FAIL, back to step 3 with the QA comment as input
6. On PASS, open the PR (`Closes #<n>`) and close the issue once it merges
7. Repeat until the backlog is empty

Run it with a goal so the harness keeps going: `/goal work through the backlog`. Stop condition: no open issue without a QA PASS comment.

## Rules

- Do not skip step 2
- The engineer does not close the issue
- QA does not fix the code, only outputs PASS or FAIL
- The orchestrator closes the issue only after QA outputs PASS
- This pipeline costs more time and tokens than a single engineer loop; for a small fix a plain prompt is enough
