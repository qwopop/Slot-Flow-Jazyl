<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project documents

Read these when relevant; they are short and kept current. When a human corrects you, update the matching document (commit your work first).

- `docs/agents/process.md` - how work is organized: roles (PM, engineer, QA), orchestrator, lifecycle
- `docs/agents/task-template.md` - the groomed-issue template
- `docs/agents/team/` - role definitions (`pm.md`, `software-engineer.md`, `qa-engineer.md`)
- Before writing tests, read `docs/agents/testing-guidelines.md`
- For anything touching the UI, read `docs/agents/design-system.md`
- Architecture, schema and API contract: `docs/specs/ARCHITECTURE.md`, `DATA_MODEL.md`, `openapi.yaml`
