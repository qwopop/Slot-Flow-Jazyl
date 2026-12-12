# Debugging record: second Viber message never answered

Skills used: **systematic-debugging** (the four phases below) and **test-driven-development** (red, green; the failing output is quoted). Issue: #101, found by the review in [code-review-viber-airtable.md](code-review-viber-airtable.md).

## Phase 1: root cause investigation
- **Symptom (as predicted by the review, not yet seen in production):** two different customer messages in one Viber chat; the second gets no answer and no error.
- **Trace the data:** raw webhook body → `JSON.parse` → `message_token` (a JavaScript number) → `String(...)` → `InboundMessage.externalMessageId` → `ingest()` → unique index `messages_dedup (conversation_id, external_id)` → the second insert is treated as a repeated delivery.
- **Reproduce:** `node -e 'console.log(String(JSON.parse("{\"t\":4912661846655238145}").t), String(JSON.parse("{\"t\":4912661846655238146}").t))'` prints `4912661846655238000 4912661846655238000`.

## Phase 2: pattern analysis
- Working examples in the repo: Telegram message ids are small integers, Meta `mid` values are strings. Only Viber's token is a bare 64-bit integer in JSON.
- Difference that matters: integers above 2^53 cannot be held by a JavaScript number.

## Phase 3: hypothesis and test
Hypothesis: the collision comes from number parsing, not from the pipeline. Test: the one-liner above (two tokens, one value). A second hypothesis for the reconnect defect (#101, part 2): the webhook handshake from Viber is signed with the **new** token, so the route needs the new token stored before `set_webhook` runs. Evidence: `handleViberWebhook` reads the token from the channel row to check the signature.

## Phase 4: implementation (test first)
1. **Red.** Tests written before any change (`tests/viber.test.ts`):
   - `answers two messages whose 64-bit tokens differ only beyond what a JavaScript number keeps` → `expected { status: 200, handled: +0 } to match object { status: 200, handled: 1 }`
   - `keeps the working connection when a reconnect with a new token fails (#101)` → `expected { …(3) } to deeply equal { …(3) }`
2. **Green, minimal.** The body is read with `message_token` quoted before parsing, so it stays text; on a failed reconnect the previous row is written back. Not "swap the order": that would make the handshake fail (Phase 3).
3. **Verify.** `npx vitest run tests/viber.test.ts` → 13 passed; full suite 344 passed (see [verification log](verification-before-completion-pr-101.md)).
4. **Guard.** `does not touch a customer's text that looks like a token` pins the one risk of the text rewrite.

Three-fix rule: no repeated fixes were needed; the first hypothesis held.
