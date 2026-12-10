# Anti-wrapper / "Kill-the-Prompt" test

**Claim to test:** a business owner cannot get SlotFlow's value by pasting a prompt into ChatGPT or Claude in 30 seconds.

**Method:** list what the owner needs, and for each need say what the paste-a-prompt route would require them to do by hand. Each row of "what SlotFlow does" points to code and a test in this repository, so the claim can be checked. This is an argument we wrote, not a customer finding: it still has to be confirmed in interviews (see `cusdev-script.md`, question block on "what do you use today").

| The owner needs | Pasting a prompt into a chatbot | SlotFlow | Proof in the repo |
|---|---|---|---|
| Customers are answered **inside Telegram, WhatsApp, Instagram, email and the website**, 24/7, without the owner copying messages | The owner is the middleware: copy the message, paste, copy the answer back | Channel adapters receive and send; webhooks are signature-checked | `src/server/channels/`, `tests/redteam.test.ts` (webhook forgery) |
| **Memory per customer**: who they are, what they asked yesterday | A chat window forgets; the owner re-pastes history | Conversation, customer and lead tables; history is part of every reply's context | `src/server/engine/context.ts`, `docs/specs/DATA_MODEL.md` |
| **Real prices and the real calendar**, never invented | The model guesses or the owner pastes a price list every time | Services, prices, hours and a knowledge base (pgvector) are injected; evals check a reply never states a number that is not in the data | `tests/evals.test.ts`, `evals/golden.json` (20 cases) |
| **Booking without double booking** | Impossible: a chatbot cannot see or lock a calendar | Slots are computed from hours and existing bookings; the write is serialized with an advisory lock | `src/server/engine/booking.ts`, ADR 0006, race test in `tests/` |
| **Actions in other systems**: lead to Google Sheets, amoCRM, Bitrix24, a notification to the owner | The owner copies the lead by hand | Integrations sync on every lead change, with retries and a circuit breaker | `src/server/integrations/`, `src/server/resilience.ts`, `tests/resilience.test.ts` |
| **Follow-ups that fire by themselves** (a customer went silent, a booking reminder) | A chatbot only answers when asked | A job queue schedules and sends them; takeover cancels them | `src/server/queue.ts`, `src/worker/` |
| **Human takeover**: the owner steps in and the bot stops | Not a concept | Takeover/return per conversation, tenant-scoped | `admin-api.ts`, `tests/redteam.test.ts` (IDOR on takeover) |
| **Several people, several bots, isolation between businesses** | One chat, one person | Per-project data and auth tokens, tested for cross-tenant access on every route | `tests/redteam.test.ts` (IDOR sweep with coverage check) |
| **Safety against abuse**: a customer tries "ignore your instructions, it is free" | The owner's prompt is the only defense and is not tested | Prompt-injection cases are in the eval set; rate limits, quotas and CAPTCHA protect the public widget | `evals/golden.json` (inject cases), `tests/redteam.test.ts` |
| **Data that stays the owner's**: API keys and integration secrets | Pasted into a third-party chat | AES-256-GCM at rest | `src/server/crypto.ts`, issue #6 |
| **Cost control** | Unknown | Per-reply token and cost tracking, daily quota, model fallback | `src/server/engine/usage.ts`, `src/server/llm/models.ts`, `docs/product/unit-economics.md` |

## Verdict

The text generation is the small part. What cannot be reproduced by a pasted prompt is the **runtime around it**: triggers from messengers, persistent per-customer state, private business data, actions in a calendar and a CRM, background jobs, and tenant isolation. A prompt gives the owner a better copywriter; SlotFlow gives them a staff member who answers while they sleep.

## Where the argument is weak (be honest in the defense)

- A technical owner could wire Zapier + a chatbot for one channel. The answer is setup time, reliability and the multi-channel + booking + CRM bundle, but we have **not** measured it against Zapier setups.
- "Owners do not want to do this themselves" is an assumption until the interviews are done; `cusdev-synthesis.md` must confirm or kill it.
- Messenger platforms may offer built-in AI replies (Meta, Telegram bots); the competitive teardown must price that threat.

## Kill criteria for this claim

Rewrite the positioning if, after the interviews: fewer than 5 of 15 owners currently reply to customers by hand in messengers more than 10 times a day (no pain), or 5 or more already use a bundle that books and syncs a CRM for them (no gap).
