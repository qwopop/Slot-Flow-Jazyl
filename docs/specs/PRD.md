# Product requirements: SlotFlow

Version: 1.4.0

Status: living document. Every acceptance criterion names the test that proves it, so this file cannot claim more than the code does. Market evidence (interviews, willingness to pay) is **not** in this file: see `docs/product/`, where each artifact is marked done or todo honestly.

## 1. Problem and target user

Small businesses in Kazakhstan and the CIS (salons, clinics, repair, courses, local shops and services) receive most enquiries in messengers. The owner or one administrator answers by hand, so replies are late or missing at night and on days off, prices and hours are repeated all day, and enquiries that should become bookings or leads are lost.

**Primary user (owner):** runs a business with 1 to 10 people, answers customers personally, is not technical, works in Russian, Kazakh or English, and will not install software or create another account.
**Secondary user (customer):** writes in a messenger or on the business website and expects a quick, correct, polite answer in their own language.

**Buyer (found by the interviews, 15 December 2026):** the marketing agency or ad freelancer who runs ads for these businesses and answers their messages. They pay per client account; the business owner approves the prices the bot quotes. Evidence: 18 stranger interviews and 4 signed letters of intent; 2 agencies agreed to a pilot, and nobody has paid yet (`docs/product/cusdev-log.md`, `docs/product/office-hours.md`). Selling to the owner directly is not supported by any interview yet.

**Track and reference product (#69):** Track A. Reference: **ConvertLabs** on TrustMRR (read 15 December 2026; listing last updated that day): booking, payments, websites and team management for home-service businesses in the US; MRR **$27,525**, $30,167 revenue in the last 30 days, $2,291,622 all-time, 465 active subscriptions, verified with Stripe; plans $67, $197 and $397 a month. SlotFlow is its **AI-native Kazakhstan edition**: instead of a booking back office the owner runs, an assistant that answers and books inside the messengers Kazakhstan businesses use, in Kazakh and Russian. **Starting niche (wedge):** agencies and ad freelancers who answer messages for their clients' businesses, with an after-hours bot per client account (`docs/product/office-hours.md`). Competitors, including Kazakhstan players: `docs/product/competitive-teardown.md`.

## 2. Product in one paragraph

The owner describes the business in one sentence; SlotFlow builds an AI assistant that answers customers in their messengers from the owner's price list, FAQ, hours and uploaded documents, books appointments, captures leads, and hands the conversation to a human when asked or when it does not know. No signup: the owner keeps a private admin link.

## 3. Scope

**In scope (built):** bot creation by chat or one line; price list, FAQ, working hours, knowledge base from files and links (RAG); channels: Telegram, WhatsApp (Cloud API and QR), Instagram, Messenger, email, website widget; appointment booking with free-slot calculation and an iCal feed; lead capture and editing; human handoff and takeover; follow-up messages; owner notifications; analytics and AI cost per reply; integrations: Google Sheets, amoCRM, Bitrix24, outbound webhooks, custom HTTP tools, an MCP server, a public REST API; Excel exports; three interface languages.

**Built, agency mode lite (#67, #68):** no SlotFlow branding for pilot agencies: an agency link with a team-issued pilot code opens bot creation without the SlotFlow logo, and that bot's dashboard and website widget hide the SlotFlow header, footer and "Made with SlotFlow" (#216); an agency plan at 15,000 ₸ per client account in the existing "Join the pilot" pricing section (#237).

**Planned, agency mode lite:** a read-only sign-off link where the business owner approves the price list and business facts, with the dashboard showing "approved", "changed since approval" or "never approved". What happened to each review decision: `docs/product/review-changes.md`.

**Cut or changed by the CEO, design and engineering reviews** (`docs/product/ceo-review.md`, `design-review.md`, `eng-review.md`):
- Hiding branding covers the bot-creation page, the bot's dashboard and the website widget, which is what the agencies asked for. Instagram and WhatsApp replies never carried SlotFlow branding.
- The owner approves prices and business facts, not tone or the prompt.
- Approval does not gate replies: the bot keeps answering after a price change, and the dashboard warns the agency.
- No agency login, workspace, billing or cross-device "My bots": these would break the no-accounts decision (ADR 0002).

**Out of scope:** payments inside the product, user accounts and passwords, a native mobile app, voice calls.

## 4. Functional requirements and acceptance criteria

| # | Requirement | Acceptance criterion | Proof |
|---|---|---|---|
| F1 | A customer message gets one answer in the customer's language | Messages arriving close together are answered once; the reply language matches the message | `tests/pipeline.test.ts`, `tests/evals.test.ts` (language) |
| F2 | The assistant states only facts the owner provided | Prices come from the price list; an unknown price or service is not invented and is logged for the owner; no ungrounded numbers | `tests/evals.test.ts` (price_grounding, no_invention), `tests/quota-rag-booking.test.ts` |
| F3 | The knowledge base is used | A question answered by an uploaded document retrieves it and uses it | `tests/quota-rag-booking.test.ts`, `tests/evals.test.ts` (knowledge_grounding) |
| F4 | Appointments are booked only into free working-hour slots | Slots respect working hours and notice; a taken slot cannot be booked, even by simultaneous requests | `tests/quota-rag-booking.test.ts` (including the concurrent case) |
| F5 | Leads are captured and synced | A shared phone number becomes a lead; edits flow to Sheets, amoCRM and Bitrix24 without duplicates; test chats are not sent | `tests/google-sheets.test.ts`, `tests/amocrm.test.ts`, `tests/bitrix24.test.ts`, `tests/lead-name.test.ts` |
| F6 | A human can take over | A request for a manager, a complaint or a configured keyword hands the chat over; the bot stays silent in human mode | `tests/evals.test.ts` (handoff), `tests/pipeline.test.ts` |
| F7 | Each channel delivers and replies | Telegram, WhatsApp, Instagram/Messenger, email and the website widget normalize into one message type and reply through their adapter | `tests/telegram-polling.test.ts`, `tests/whatsapp.test.ts`, `tests/meta-messaging.test.ts`, `tests/email.test.ts`, `tests/widget.test.ts`, `tests/whatsapp-qr.test.ts` |
| F8 | Access without accounts | The admin link is a 256-bit secret; only its hash is stored; rotating it invalidates the old one | `tests/redteam.test.ts` (authentication) |
| F9 | The owner can export and integrate | Excel exports, iCal feed, REST API and MCP endpoint return documented shapes | `tests/openapi.test.ts`, `tests/mcp-api.test.ts`, `tests/leads-export.test.ts` |

## 5. Non-functional requirements

| # | Requirement | Proof |
|---|---|---|
| N1 | One owner can never read or change another owner's data | `tests/redteam.test.ts` (IDOR on every id route) |
| N2 | Secrets (bot tokens, mailbox passwords, CRM tokens, Sheets address) are encrypted at rest | `tests/google-sheets.test.ts`, `docs/specs/DATA_MODEL.md` invariants |
| N3 | Abuse is limited: per-IP and per-bot rate limits, CAPTCHA on bot creation, a daily AI quota that cannot be overdrawn | `tests/redteam.test.ts`, `tests/quota-rag-booking.test.ts` |
| N4 | The public contract does not drift: spec, generated types, schema document and real responses agree | `tests/openapi.test.ts`, `tests/data-model.test.ts`, `npm run api:check` |
| N5 | Third-party failures degrade gracefully: bounded retries with backoff and jitter, a circuit breaker, replies unaffected by a CRM outage | `tests/resilience.test.ts` |
| N6 | Three languages everywhere: a missing translation fails the build | `npm run i18n:check` |
| N7 | No secret ever enters git | gitleaks over the full history in CI |

## 6. Measurable targets

Only targets that can be measured with what exists. Latency and capacity targets are **unmeasured** until load tests are run on a deployed environment (`docs/load-testing/`).

- Reply correctness on the golden set: 100 % offline, at least 85 % with a live model (`docs/agents/EVALS.md`).
- Zero ungrounded numbers in replies on the golden set.
- Every change traceable to a labeled GitHub issue (CI cannot check this; it is a review rule).

## 7. Risks

| Risk | Mitigation today | Open |
|---|---|---|
| The model invents prices or promises | context contains only owner data; grounding evals; unknown questions are logged | live-model eval run |
| A provider (LLM, CRM) is down | model fallback chain, retries, circuit breaker | none known |
| WhatsApp QR (unofficial protocol) can be blocked by WhatsApp | it is optional and labelled as such; the official Cloud API exists | owner education |
| Free LLM models are rate-limited | fallback across providers, daily quota | cost model needs real traffic |

## 8. Release plan and open decisions

Deployment, domain, public pilots and the validation work are outside this document and tracked in their own issues. Open: the pricing model. The product is free today; the agency plan (15,000 ₸ per client account) is a pilot request, not a charge.
