# Groomed task template

Every GitHub Issue is rewritten into these four sections by the PM before anyone implements it (see `team/pm.md`). Keep the labels from `CLAUDE.md` (`feature`, `bug`, `spec`, ...) on the issue.

```markdown
## Goal

One or two sentences on what should be true when this is done.

## Acceptance criteria

- [ ] A statement you can check by looking at the result (a screen, an API response, a test)
- [ ] One line per case, including the awkward ones (empty input, wrong language, quota exceeded, channel down)

## Out of scope

- Something that does not belong in this task, moved to #TASK-NUMBER

## Constraints

- Files this should stay inside (e.g. `src/server/integrations/`, `src/components/dashboard/`)
- Libraries to use (no new dependency without asking)
- Guidelines to follow (`testing-guidelines.md`, `design-system.md`, `docs/specs/openapi.yaml`)
- i18n: every new user-facing string exists in en, kk and ru
```
