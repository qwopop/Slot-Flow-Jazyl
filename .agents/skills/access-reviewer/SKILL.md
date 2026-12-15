---
name: access-reviewer
description: Use when adding or changing an API route under src/app/api, a webhook, an admin or v1 endpoint, anything that reads a project, channel or customer by an id from the request, or when reviewing a possible IDOR, auth bypass or forged webhook in SlotFlow.
---

# Access reviewer

Every request to SlotFlow is one of: the owner with their admin token, a messenger platform calling a signed webhook, a website visitor in the chat widget, or an anonymous visitor of the landing page. Review a route by asking which of these may call it and what stops the others.

## Workflow

1. **Run the route map** from the repository root:

   ```bash
   node .agents/skills/access-reviewer/scripts/review-routes.mjs
   ```

   It prints every handler in `src/app/api/**/route.ts` with the guard found in its code (owner token via `requireProject`, webhook secret header or signature, verify token, captcha, secret token in the URL) or the reason it is public from `public-routes.json`. It exits 1 on a handler with neither, and on an allowlist entry whose handler no longer exists.
2. **List the actors** for the route: owner of project A, owner of project B, a widget visitor of A, an anonymous caller, a forged platform webhook. A valid token for one project is not access to another.
3. **Follow the ids.** Every `channelId`, `key`, conversation, lead or booking id taken from the URL or body must be looked up together with the caller's `project_id` (`WHERE project_id = ${p.id} AND id = ...`). A lookup by id alone, then a check afterwards, is the usual hole.
4. **Check webhooks** in the service function, not only in the route: the secret or HMAC is compared with `safeEqual` over the raw body before anything is parsed or stored, and a missing header means 401.
5. **Check public routes** for what they disclose (no tenant names, ids or message text) and what limits abuse (`rateLimit`, captcha, quota). Edge rate limits in the Traefik ingress are a second layer, not the only one.
6. **Prove it.** A confirmed hole gets a failing test in `tests/redteam.test.ts` and its own `bug` + `security` issue before the fix (`CLAUDE.md`, rule 3). A new public handler gets a one-line reason in `public-routes.json` in the same PR.

## Limits

The script is a textual check: it sees the guard's call or header in the handler, not whether the guard is right, and it does not follow guards that live in a called function (`POST /api/projects` checks its captcha inside `createProjectFromRequest`, so it is on the public list with that reason). It does not cover pages, server actions or the worker. It is a map for the review, not the review.
