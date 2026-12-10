<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project workflow (SlotFlow)

- Use the `Makefile` for common commands: `make run` (web + worker), `make test`, `make check` (everything CI runs), `make migrate`, `make api`. `make help` lists all.
- Install dependencies with `npm install` / `npm install <pkg>`; no other package manager.
- Dashboard calls to the backend go through `src/lib/admin-client.ts` only.
- The HTTP contract is `docs/specs/openapi.yaml`. Change it in the same commit as the route, then `make api`.
- Every user-facing string goes in all of `en`, `kk`, `ru`.
- Migrations are forward-only SQL in `db/migrations/`; run `npm run docs:data-model` afterwards.
- Regularly commit code to git: small commits, imperative subject, `Refs #<issue>`.
- Full process: `docs/DEVELOPMENT.md`. Product requirements: `docs/specs/PRD.md`.
