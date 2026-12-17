# Show bot-answered night conversations and share next to the night figure in owner analytic

Issue #270

I've finished reading the analytics code, dashboard tile, OpenAPI schema and MCP `get_stats`. Here is the spec.

# Spec: Night conversations answered by the bot (Issue #270)

Follows up #267. Refs #270. Labels: `feature`, `product`.

## Problem
The owner dashboard already shows **Night messages (20:00–09:00)**, which counts inbound customer messages. It doesn't show whether the bot answered those customers. An agency can't use it to prove to its client that after-hours leads got a reply (CusDev pain 1). We are **not** adding a second after-hours figure. We are adding a line under the existing night tile.

## Definitions
- **Night inbound:** `m.direction = 'in'` whose hour in the project's time zone (`p.timezone`, default `Asia/Almaty`) is `>= 20` or `< 9`. This is exactly the rule the current `night` total uses.
- **Night conversation:** a non-test conversation (`NOT c.is_test`) of this project (`m.project_id = p.id`) that has at least one night inbound with `m.created_at >= since`. `since` is the same `now - days` window the existing analytics use.
- **Answered:** the conversation has at least one message with `direction = 'out' AND sender = 'bot' AND NOT is_followup` created **after the conversation's earliest night inbound in the window**.
  - Follow-up nudges (`is_followup = true`, `engine/reply.ts`, mode `followup`) do **not** count.
  - Owner messages (`sender = 'owner'`) do **not** count.
  - There is no time limit: a bot reply sent days later still counts. The wording says "conversations answered by the bot", not "answered that night" (see Out of scope).
- **Share:** `round(100 * answered / conversations)`. It is `null` when `conversations = 0`.

## Scope
1. **`src/server/engine/analytics.ts` → `projectAnalytics`.** This is the file to change. The issue names `src/server/analytics.ts`, which doesn't exist. Add one query, written as a single CTE:
   - The CTE takes `min(m.created_at)` per conversation over night inbounds, filtered by `m.project_id = p.id AND NOT c.is_test AND m.created_at >= since`.
   - An `EXISTS` subquery then looks for a qualifying bot reply, using the `messages (conversation_id, created_at)` index.
   - No per-message `LATERAL`.
   - Return it as a new **top-level** field `nightReplies: { conversations: number; answered: number; share: number | null }`.
   - It must not go inside `totals`, because MCP `get_stats` returns `r.totals` as-is (`src/server/mcp.ts:113-116`). Keeping it out of `totals` means MCP output doesn't change.
2. **`docs/specs/openapi.yaml`, `Analytics` schema.**
   - Add `nightReplies` to `required`.
   - Define it as `type: object`, `required: [conversations, answered, share]`.
   - `conversations` and `answered` are `integer`. `share` is `[integer, "null"]`.
   - Regenerate `src/lib/api-types.ts` with `npm run api:types`.
   - This is an additive change: the schema has no `additionalProperties: false`. It reaches `GET /api/admin/analytics` and the public, owner-token-scoped `GET /api/v1/analytics`.
3. **`src/components/dashboard/AnalyticsTab.tsx`.**
   - Add `nightReplies` to the local `Data` interface.
   - Replace the `[label, value]` 2-tuple with a tile that has an optional `sub` line, for example `{ label, value, sub? }`.
   - The night tile keeps its message count as the main value. Its sub-line shows `dash.analytics.nightAnswered`.
   - If `share` is `null`, no sub-line is rendered.
   - There are still 9 tiles, and keys stay unique (`key={label}`).
4. **i18n: new key `dash.analytics.nightAnswered`** in en, kk and ru.
   - The wording says **conversations** explicitly, so owners don't compare it with the message count above it.
   - It uses a plural-neutral pattern, because `f()` has no plural rules:
     - en: `"Conversations answered by the bot: {answered} of {total} ({share}%)"`
     - ru: `"Диалогов с ответом бота: {answered} из {total} ({share}%)"`
     - kk: `"Бот жауап берген диалогтар: {total} ішінен {answered} ({share}%)"`
   - The existing `night` label stays as it is.

## Out of scope
- Response-time SLA, or an "answered that night / within N minutes" figure.
- MCP `get_stats` output, public landing stats (`src/server/engine/stats.ts`) and `src/content/docs.ts`.
- Per-day breakdown of night conversations, and changes to the chart or table.
- Changing the existing `night` message count or how it is defined.
- New migrations or indexes.

## Acceptance criteria
Every DB fixture is built at fixed **Asia/Almaty wall-clock times** on calendar dates 2–3 days ago (10 days ago for F), and called with `days = 7`. Fixtures are not built as offsets from `Date.now()`, so a run near midnight can't move a fixture across the window edge or across the 20:00/09:00 boundary.

| # | Criterion | How it's tested |
|---|-----------|-----------------|
| AC1 | Conversation A has a night inbound at 23:00 and a non-follow-up bot reply at 23:01. It is counted in `conversations` and in `answered`. | new `tests/night-replies.test.ts` |
| AC2 | Conversation B has a night inbound at 02:00 and no outbound message. It is counted in `conversations` but not in `answered`. | same |
| AC3 | Conversation C has a night inbound at 21:00 and only a bot follow-up (`is_followup = true`) afterwards. It is not answered. Conversation D has a night inbound at 22:00 and only an owner reply afterwards. It is not answered either. | same |
| AC4 | Conversation E has only day inbounds (12:00), plus a bot reply. It is not counted in `conversations`. | same |
| AC5 | Conversation F has a night inbound 10 days ago (outside `days = 7`) and a bot reply. It is not counted. | same |
| AC6 | A test conversation (`is_test = true`) with an answered night inbound is not counted. A second project with answered night conversations does not change project 1's numbers (tenancy). | same |
| AC7 | Conversation G has a bot reply at 20:30, then a night inbound at 21:00, and nothing after that. It is not answered: the reply has to come after the earliest night inbound. | same |
| AC8 | With fixtures A–G, `nightReplies` equals `{ conversations: 5, answered: 1, share: 20 }`. A project with no night inbounds returns `{ conversations: 0, answered: 0, share: null }`. | same |
| AC9 | The existing `totals` keys and values don't change, and `totals` has no `nightReplies` key. That means MCP `get_stats` output is unchanged. | same, plus existing `tests/mcp-api.test.ts` passes |
| AC10 | The OpenAPI `Analytics` schema includes `nightReplies` with the types above, and `src/lib/api-types.ts` matches it. | `npm run api:check`, `tests/openapi.test.ts` |
| AC11 | `dash.analytics.nightAnswered` exists in en, kk and ru and contains the placeholders `{answered}`, `{total}` and `{share}`. | `npm run i18n:check`, plus a placeholder assertion in the new test |
| AC12 | The dashboard Analytics tab shows the night tile with the sub-line (for example "… 1 of 5 (20%)") and still renders 9 tiles. | `e2e/app.spec.ts`: extend the analytics check (seed one answered night conversation in `e2e/seed.mts`) |
| AC13 | Typecheck, lint, knip and build pass. | `npm run typecheck`, `npm run lint`, `npm run knip`, `npx next build` (`ship-check` skill) |

## Notes for dev
- Open the `access-reviewer` skill. The response of the public `/api/v1/analytics` route changes, even though the route itself doesn't.
- The night-hour test inside the CTE must use the same `extract(hour … AT TIME ZONE ${tz})` expression as the existing `night` total, so the two figures always agree on what "night" means.
