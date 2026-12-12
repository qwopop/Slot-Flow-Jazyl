---
name: add-channel
description: Checklist for adding a new messenger or inbound channel (Viber, VK, LINE, Signal, SMS, a second Telegram connection type, anything customers write from) to SlotFlow. Make sure to use this skill whenever the task is to make the bot answer people on a new messaging platform or add a new adapter under src/server/channels, even if the user only names the platform and never says "channel". It covers the migration for the channel type constraint, the adapter, webhook signature check, admin routes, the dashboard panel, en/kk/ru strings and tests. Not for fixing or restyling an existing channel, and not for CRM or spreadsheet integrations (use add-integration).
---

# add-channel

A channel does two things: turn what the platform sends into one `InboundMessage`, and send text back through a `ChannelAdapter`. Everything after that (reply pipeline, booking, leads, quota) is shared.

## Workflow

1. **Type and migration**: add the name to `ChannelType` in `src/server/channels/types.ts` **and a forward-only migration that re-creates `channels_type_check`** with the new value (see `004_messenger_channel.sql`, `012_viber_channel.sql`); without it the first insert fails. Then add the display name to **all four** label maps: `CHANNEL_NAMES` in `src/server/engine/booking.ts`, `CHANNEL_LABELS` in `src/server/integrations/google-sheets.ts`, and the `CHANNEL(S)` / `CHANNEL_NAMES` constants in `components/dashboard/BookingsTab.tsx` and `DialogsTab.tsx`. If the platform only allows replies within a time window, also add it to `WINDOWED_CHANNELS` in `engine/followups.ts`.
2. **Adapter** in `src/server/channels/<name>.ts` implementing `sendText`, `sendTyping`, `downloadMedia` (see `types.ts`). Register it in `adapterFor` in `src/server/channels/index.ts`.
3. **Inbound**:
   - webhook platforms: a route under `src/app/api/...` that **verifies the platform's signature** before doing anything, builds an `InboundMessage` and calls the pipeline (`src/server/engine/pipeline.ts`). Follow `meta-messaging.ts` / `whatsapp.ts`.
   - polling platforms: a poll function started from `src/worker/index.ts` (see `email.ts`, `telegram-service.ts`).
   - Deduplicate on `externalMessageId` so a repeated delivery does not double-answer.
4. **Credentials**: stored in `channels.credentials_enc` via `encrypt`. One platform identity must not attach to two projects: check `(type, external_id)` against other projects yourself and answer 409 (the unique index alone gives a 500). If the platform registers the webhook through an API call, insert the channel row first (the platform may call back immediately) and delete it again when registration fails.
5. **Admin**: connect/disconnect/health routes in `src/server/admin-api.ts`, a card in `ChannelsTab.tsx`, strings in en, kk and ru (the card's labels plus the `errors` codes the module throws; `npm run i18n:check` fails otherwise).
6. **Contract and docs**: routes in `docs/specs/openapi.yaml` (webhook route and an info schema included), `npm run api:types`, `npm run docs:data-model` (the check constraint is part of it), update the channel table and the diagram in `docs/specs/ARCHITECTURE.md`.

## Wiring check (helper script)

After steps 1-6, and again before the PR:

```bash
node .agents/skills/add-channel/scripts/check-channel.mjs <type>   # e.g. viber; add --test <name> if the tests share a file
```

It prints `ok` or `MISSING -> what to add` for the type union, the migration, the four label maps, `adapterFor`, the OpenAPI route, `ARCHITECTURE.md` and the test file, and exits 1 until nothing is missing. It reads files only. It cannot judge the adapter, the signature check or the strings; do those by hand.

## Tests

- an inbound fixture becomes a reply through a **fake** platform client (inject it; never call the live API);
- a bad signature is rejected, a duplicate delivery answers once;
- credentials are not readable in the raw column;
- build token-shaped fixtures at runtime (`"a".repeat(16)`), not as literals: gitleaks scans the history;
- `makeProject()` already creates other channels, so filter by `type` when asserting rows;
- keep functions under the complexity ceiling (15): a lookup table of converters per message type instead of a long `switch`; do not export what only the file itself uses (knip).

Then run the wiring check above and the **ship-check** skill.
