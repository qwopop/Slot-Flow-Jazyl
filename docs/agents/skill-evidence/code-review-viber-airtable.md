# Code review: Viber channel and Airtable integration

Skills used: **requesting-code-review** (this review, using its `code-reviewer.md` template) and **receiving-code-review** (the "Response" section). Issue: #59 (skills), bugs found: #101.

How it was run, honestly: the skill says to dispatch a reviewer subagent with a crafted context. This session had no instruction to spawn agents, so the author of the code reviewed the diff themselves in a separate pass after merge, following the template's checklist. That is weaker than a fresh reviewer and is the reason the review found two defects only now.

- **Base:** `4dbf77d` (main before the Viber PR, #98) **Head:** `ceb5a46` (main after the Airtable PR, #100). Run `git diff 0f6e60e..ceb5a46 --stat` to see the range; main's merge commits are `37a3d97` and `ceb5a46`.
- **Plan / requirements:** issues #97 and #99 (acceptance criteria), `.agents/skills/add-channel/SKILL.md`, `.agents/skills/add-integration/SKILL.md`.

## Strengths
- Both features follow the repo's pattern: module, migration, job type or adapter, admin routes, panel, i18n, openapi, data model, tests against fakes.
- Credentials are encrypted at rest and tests assert it; signatures are verified before any work; the Viber media download goes through the SSRF-safe fetch.
- Airtable connect proves the credentials before saving anything.

## Issues

### Important
1. **Viber `message_token` loses precision** (`src/server/channels/viber.ts`, `handleViberWebhook`). The token is a 64-bit integer; `JSON.parse` rounds `4912661846655238145` and `...146` to the same number, `String()` gives the same `externalMessageId`, and `messages_dedup (conversation_id, external_id)` drops the second customer message. Verified in Node. Effect: a customer's message silently gets no answer. → fixed in #101.
2. **A failed reconnect destroys the working Viber connection** (`connectViber`). For an existing channel the stored token is overwritten before `set_webhook` is attempted; if Viber refuses, the channel keeps the new, unregistered token. → fixed in #101 (previous row restored on failure; the order cannot simply be swapped, because Viber's handshake call is signed with the new token and the route reads the stored one).

### Minor (not changed)
3. The `message_token` fix rewrites the first `"message_token":<digits>` in the raw body. A customer cannot reach it with their own text: inside a JSON string the quotes are escaped (`\"message_token\":1`), and the backslash before the closing quote breaks the pattern `"message_token"\s*:`. Checked with a one-liner and pinned by the test `does not touch a customer's text that looks like a token`.
4. Airtable connect reads one record, so it proves a read scope only. A token without `data.records:write` is accepted at connect and fails at the first sync with `airtable_forbidden` in `last_error` (visible in the dashboard, job retries). A write probe would create junk records, so it is not done.
5. The Airtable `Status` text follows the owner's UI language at the time of each update; records written before a language change keep the old wording until the lead changes.
6. Initial "send all" is capped at 300 leads, like Sheets, amoCRM and Bitrix24.
7. The new dashboard panels were never rendered in a browser.

## Declined to judge
- Viber and Airtable field names and status codes against the live services: no token or network, only fakes written from the public documentation.
- Visual design of the two panels: no browser run in this review.
- Whether Viber is the right next channel for Kazakhstan: a product question (#67, #70).

## Verdict
Plan alignment: yes for every acceptance criterion in #97 and #99. Ready to merge: it was merged. **With fixes:** items 1 and 2 should have been caught before merge; they are now covered by failing-first tests.

## Response (receiving-code-review)

Each item was checked against the code before acting; none was accepted on the strength of the review alone.

| # | Check done | Result | Action |
|---|---|---|---|
| 1 | `node -e` with both tokens; failing test written first | confirmed (`4912661846655238000` twice) | fixed, test `answers two messages whose 64-bit tokens differ...` |
| 2 | failing test: reconnect with a refused webhook, compare the row before and after | confirmed (credentials changed) | fixed, test `keeps the working connection when a reconnect...` |
| 3 | reread the payload order in the Viber docs and the regex | acceptable, documented in the code comment | none |
| 4 | the fake and the API shape: a probe write would create data in the owner's table | real limitation, no safe fix | documented here and in the Airtable panel's note path (`last_error`) |
| 5 | read `recordFields` | true, harmless | none |
| 6 | same constant in all four integrations | shared limitation | none |
| 7 | no browser run existed | true | run with a browser skill (see `SKILLS_INVENTORY.md`) |
