# Task template

The PM writes every issue in this shape before implementation starts. It has the same four sections as the [feature issue form](../../.github/ISSUE_TEMPLATE/feature.yml) (whose "Out of scope / notes" field is the Out of scope section).

```markdown
## Goal

One or two sentences on what is true when this is done, and why. Background you checked
(file, command, commit) goes here, so the engineer does not have to rediscover it.

## Acceptance criteria

- [ ] A statement someone can check by running a command or looking at a screen: yes or no
- [ ] One line per case, including the awkward ones (empty input, no permission, provider down, second language)

## Out of scope

- What does not belong in this task, with a link to the follow-up issue it moved to (#<n>)

## Constraints

- Files or modules the change should stay inside
- Libraries to use or not to add
- Rules that apply (three languages, OpenAPI updated in the same PR, forward-only migrations, no live networks in tests)
```

Labels: one for the type (`feature`, `bug`, `spec`, `docs`, ...) and at least one for the area (`infra`, `security`, `ai-agent`, `product`, ...).
