# Product requirements

The specification step of the build workflow ([`../DEVELOPMENT.md`](../DEVELOPMENT.md)). It says what SlotFlow does and for whom; [`ARCHITECTURE.md`](ARCHITECTURE.md) says how, [`openapi.yaml`](openapi.yaml) is the HTTP contract. Change this file in the same PR as the behaviour (`spec` label).

Draft written from the README and the code. Items marked *to validate* are assumptions that the customer-development work in `../product/` must confirm or cut.

## 1. Problem

Small businesses in Kazakhstan and the CIS (salons, clinics, studios, shops) take most orders and bookings in messengers. The owner answers by hand, often late, and loses leads at night and on days off. Existing chatbot builders need signup, payment and setup work that these owners will not do. *(to validate)*

## 2. Users

| Role | Who | What they do |
|---|---|---|
| Owner | the business owner or administrator | describes the business, tests the bot, connects channels, reads conversations, takes over a chat |
| Customer | the owner's client | writes to the business in a messenger or website chat, in any of the three languages |
| Operator | us | runs the platform: kill switch, quotas, abuse handling |

## 3. Core flow

1. **Create.** The owner opens the site and chats with an assistant that asks about the business: services and prices, hours, address, phone. A card fills in live. No signup and no login.
2. **Get access.** The owner receives a private admin link `/bot/<token>`. The token is a 256-bit secret; only its SHA-256 hash is stored. Whoever holds the link administers the bot.
3. **Test.** The owner talks to the bot in the dashboard exactly as a customer would.
4. **Connect.** The owner connects Telegram (first), then WhatsApp, Instagram, Messenger, email or the website widget.
5. **Run.** The bot answers customers from the price list, FAQ and knowledge base, books appointments, captures leads, and hands over to a human when asked or when it is unsure.
6. **Follow up.** The owner sees conversations, leads and bookings, and receives Telegram notifications. Leads sync to Google Sheets, amoCRM or Bitrix24.

## 4. Functional requirements

| # | Requirement | Where it lives |
|---|---|---|
| F1 | Create a bot from a conversation; no account | `src/server/create-project.ts`, `src/app/` |
| F2 | Admin access only through the private link; the token is never placed in an API URL (sent as `X-Admin-Token`) | `src/server/admin-api.ts`, `src/lib/admin-client.ts` |
| F3 | Answer customers in the language they write in: English, Kazakh, Russian | `src/server/lang.ts`, `src/server/engine/` |
| F4 | Ground answers in the business data: rules, price list, FAQ, uploaded files and links (RAG over pgvector) | `src/server/knowledge/` |
| F5 | Book appointments and capture leads through tool calls; hand over to a human | `src/server/engine/tools.ts` |
| F6 | Channel adapters behind one send/receive interface: Telegram, WhatsApp, Instagram, Messenger, email, website chat | `src/server/channels/` |
| F7 | Several LLM providers with automatic fallback; an offline deterministic provider when no key is set | `src/server/llm/` |
| F8 | Integrations: Google Sheets, amoCRM, Bitrix24, notified by `leadChanged` | `src/server/integrations/` |
| F9 | Public owner REST (`/api/v1`) and an MCP server for the same data | `src/server/v1-routes.ts`, `src/server/mcp.ts` |
| F10 | Every user-facing string exists in `en`, `kk` and `ru`; a missing key fails the build | `src/i18n/dictionaries/` |

## 5. Fair use and safety

- Daily AI-reply quota per bot; an owner's own API key (stored encrypted) lifts it.
- Per-IP and per-bot rate limits; CAPTCHA and a daily creation limit per IP on bot creation.
- Global kill switch (`AI_KILL_SWITCH`) stops all AI replies.
- Bots inactive for 90 days are deleted after a warning.
- Secrets never go to git. `ENCRYPTION_KEY` is never changed once data exists.

## 6. Non-goals (for now)

Payments, user accounts and passwords, a mobile app, voice calls, multi-user teams per bot.

## 7. Acceptance criteria

- A new owner reaches a working, testable bot in the dashboard without signup, in under five minutes. *(target, not yet measured)*
- With no AI key set, the whole flow still works on the offline provider.
- A customer message in a connected channel receives one answer, even if several messages arrive in quick succession (debounce).
- No route exists in code without an entry in `openapi.yaml`, and the other way round (`tests/openapi.test.ts`).
- Restarting the web or worker process loses no work: all state and the job queue live in PostgreSQL.

## 8. Open questions

- Which messenger do the first 10 paying-intent owners use most? *(drives channel order)*
- What reply latency feels human but not slow? (`REPLY_PACING`, 10-40 s today)
- What does one active bot cost per month at 1K / 10K / 100K bots? (`../product/unit-economics.md`)
