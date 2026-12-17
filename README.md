<div align="center">

<a href="https://app.slotflow.kz"><img src="docs/assets/logo-spin.svg" alt="SlotFlow logo" width="80" height="80"></a>

# SlotFlow

**An AI sales assistant that answers your customers in Telegram, WhatsApp, Instagram, email and on your website, day and night.**
Built for small businesses in Kazakhstan and the CIS. Speaks Kazakh, Russian and English.

[![Live](https://img.shields.io/badge/live-app.slotflow.kz-0f7a5c?style=flat-square)](https://app.slotflow.kz)
[![CI](https://github.com/qwopop/Slot-Flow-Jazyl/actions/workflows/ci.yml/badge.svg)](https://github.com/qwopop/Slot-Flow-Jazyl/actions/workflows/ci.yml)
[![Security](https://github.com/qwopop/Slot-Flow-Jazyl/actions/workflows/security.yml/badge.svg)](https://github.com/qwopop/Slot-Flow-Jazyl/actions/workflows/security.yml)
![Languages](https://img.shields.io/badge/languages-қазақша%20·%20русский%20·%20english-0f7a5c?style=flat-square)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?style=flat-square)

<img src="docs/assets/screenshots/hero-dialogs.webp" alt="SlotFlow dashboard: every conversation from every channel in one place, with the order the bot captured on the right" width="100%">

<sub>One inbox for every channel. The bot replied, the owner stepped in, and the order became a lead on its own.</sub>

</div>

Free AI sales assistant for messengers (Telegram first) for small businesses in Kazakhstan and the CIS.
Describe your business in one line → get a bot → test it → connect Telegram. **No signup, no login, no payments.**

- Three languages everywhere: English, Қазақша, Русский (`/en`, `/kk`, `/ru`). A missing translation key fails the build.
- Access by a private admin link `/bot/<token>` (256-bit secret, only its SHA-256 hash is stored).
- Fair use: daily AI-reply quota per bot, per-IP and per-bot rate limits, CAPTCHA + daily creation limit, global kill switch, optional own API key (encrypted) that lifts the quota.
- Bots inactive for 90 days are deleted after a warning.

## Live

| Environment | URL |
|---|---|
| Production | https://app.slotflow.kz (API: https://api.slotflow.kz; `slotflow.kz` redirects here). SSL Labs A+ |
| Dev | https://dev.slotflow.kz (AKS, Sweden Central; `/api/ready`), deployed on every merge to `main` |
| Observability | https://obs.slotflow.kz (Grafana, protected) |

Run it locally in a few minutes: see [Run locally](#run-locally).

## See it in action

Real screens from a demo coffee shop bot on production. Personal data is blurred. Click any image to open it full size.

### 1. Customers write wherever they like, and the bot answers in their language

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/telegram-phone.webp" alt="Telegram: the bot gives prices, suggests a pastry and takes the order with name and phone"><br><b>Telegram</b>: the customer asks for a price, the bot suggests a pastry, mentions the evening discount and takes the order with a name and phone number.</td>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/widget-kazakh.webp" alt="Website chat widget answering in Kazakh and Russian"><br><b>Website widget</b>: one line of code on any site. The customer switches from Kazakh to Russian and the bot follows. After hours it still takes the order and promises a reminder at 09:00.</td>
  </tr>
  <tr>
    <td colspan="2" valign="top"><img src="docs/assets/screenshots/email-reply.webp" alt="The bot answering a customer email with the price from the menu"><br><b>Email</b>: connect any mailbox (Gmail, Outlook, Yandex, Mail.ru, your own domain). The bot replies in the same thread with the real price from your menu. WhatsApp, Instagram and Messenger work the same way.</td>
  </tr>
</table>

### 2. The owner sees everything and can step in at any moment

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/leads.webp" alt="Leads table with Excel and CSV export"><br><b>Leads</b> are created from the conversation itself: name, phone, what they want. Table or board, export to Excel or CSV.</td>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/takeover.webp" alt="Owner takes over the chat, the bot stays quiet"><br><b>Take over</b> any chat with one click. The bot goes quiet until you hand the chat back.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/why-this-answer.webp" alt="Why did the bot answer this way: model, tokens, cost, instruction parts"><br><b>"Why this answer?"</b> on every reply: language, model, tokens, cost (here $0.00018) and which parts of your data were used.</td>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/missing.webp" alt="Questions the bot could not answer"><br><b>What is the bot missing?</b> The bot never invents prices or promises. Questions it could not answer land here, so you know what to add.</td>
  </tr>
</table>

<img src="docs/assets/screenshots/analytics.webp" alt="Analytics: messages, bot replies, night messages, leads, response times" width="100%">

<p align="center"><sub><b>Analytics</b>: messages, night-time messages the bot handled, leads, handoffs to a human and response times (median 13 s).</sub></p>

### 3. Leads go straight into the tools you already use

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/google-sheet.webp" alt="Leads arriving as rows in Google Sheets"><br><b>Google Sheets</b>: every lead is a row and updates when its status changes. No Google Cloud setup.</td>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/bitrix-kanban.webp" alt="Lead from the bot as a deal in the Bitrix24 kanban"><br><b>Bitrix24</b>: every lead becomes a deal, and its stage follows the lead status.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/bitrix-settings.webp" alt="Bitrix24 integration settings with status mapping"><br>Map each lead status to your own CRM stage. amoCRM works the same way.</td>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/email-channel.webp" alt="Email channel connected"><br>All channels are set up on one page: Telegram, WhatsApp, Instagram, Messenger, email and the website widget.</td>
  </tr>
</table>

### 4. Manage your bot from ChatGPT

SlotFlow is an MCP server. Connect it to ChatGPT (or any MCP client) and ask about your business in plain words.

<table>
  <tr>
    <td width="40%" valign="top"><img src="docs/assets/screenshots/chatgpt-connect.webp" alt="OAuth consent screen to connect ChatGPT to a SlotFlow bot"><br>Secure OAuth consent. ChatGPT can read and update, but it cannot delete anything, and it can message a customer only with a code sent to your Telegram.</td>
    <td width="60%" valign="top"><img src="docs/assets/screenshots/chatgpt-leads.webp" alt="ChatGPT answering how many leads the bot has, with live data"><br>"How many leads do I have?" ChatGPT gets live data straight from your bot.</td>
  </tr>
</table>

### 5. Set it up and test it before customers see it

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/settings.webp" alt="Bot settings: name, tone, languages, time zone, AI model"><br><b>Settings</b>: tone of voice, reply language (auto-detects the customer's), time zone, AI model.</td>
    <td width="50%" valign="top"><img src="docs/assets/screenshots/test-chat.webp" alt="Test chat where the bot politely stays on topic"><br><b>Test chat</b>: asked for a haircut at a coffee shop, the bot stays on topic and invites the customer in for coffee.</td>
  </tr>
</table>

## How it fits together

```mermaid
flowchart LR
    C["Customer<br/>Telegram / WhatsApp / Instagram / Messenger / email / website chat"] --> A["Channel adapters<br/>(webhooks, polling, IMAP)"]
    A --> Q[("PostgreSQL<br/>+ pgvector<br/>job queue")]
    Q --> W["Worker<br/>reply pipeline, follow-ups, indexing, syncs"]
    W --> L["LLM providers<br/>OpenAI / Gemini / OpenRouter / Groq<br/>(automatic fallback)"]
    W --> K["Knowledge base<br/>(RAG over uploaded files and links)"]
    W --> I["Integrations<br/>Google Sheets / amoCRM / Bitrix24"]
    W --> A
    O["Owner dashboard<br/>(Next.js, private admin link)"] <--> Q
```

## Repository map (course deliverables)

| Area | Where | Status |
|---|---|---|
| Specs: PRD, architecture, data model, OpenAPI, ADRs | `docs/specs/`, `docs/adr/` | done (versioned; CI fails on drift) |
| Product evidence: gstack reviews, interview script, log and synthesis, validation proof, competitive teardown, anti-wrapper proof, unit economics, fake-door pricing, funnel | `docs/product/` | 18 Mom Test interviews, gstack office hours and CEO / design / eng reviews, 4 signed LOIs, Track A reference; **nobody has paid yet**, 0 of 3 feedback-to-ship cycles, unit economics still a model |
| Agent harness: custom skills, orchestrator (graph, phone trigger, FinOps), AI On-Call responder, evals | `.agents/skills/`, `orchestrator/`, `docs/agents/` | built and tested; 3 custom and 11 GitHub skills (gstack included) used with evidence ([inventory](docs/agents/SKILLS_INVENTORY.md)); 4 real orchestrator runs (1 PR, 3 architect escalations, **$8.30/feature**, [FinOps](docs/agents/FINOPS.md)); **no phone-triggered deploy yet** |
| Quality gates: CI, lint ratchet, dead code, Semgrep, gitleaks, CodeQL, Trivy | `docs/infra/QUALITY_GATES.md`, `docs/infra/SECURITY_SCANNING.md` | done |
| Tests: unit and integration (Vitest), red-team, evals, browser E2E (Playwright) | `tests/`, `e2e/`, `docs/infra/E2E.md` | done |
| Containers, Helm chart, Terraform (Azure AKS), OpenTelemetry stack, backups, runbooks, SLOs | `Dockerfile`, `infra/`, `docs/infra/` | live on Azure AKS: production at `app.slotflow.kz` (manual promote with approval), dev at `dev.slotflow.kz` (every merge), automatic TLS (A+), keyless GitHub Actions deploy, Grafana at `obs.slotflow.kz`; prod game day run ([postmortem 01](docs/infra/postmortem-01.md)); **live phone alert not done yet** |
| Load simulator (k6 + browser, 4 personas, 7 tiers) | `load-test/`, `docs/load-testing/` | 1K-50K measured on the dev cluster ([REPORT.md](docs/load-testing/REPORT.md)): no errors to 10K from inside the cluster; from outside, the dev database restarts at its memory limit from 10K, 25K fails 42 % and 50K was cancelled when prod went down; 75K-100K not run |
| Chaos game day, postmortem | `docs/infra/` | prod scenarios run 15 Dec: pod kill 0 errors in 116 probes; database failover 33 s outage, fixed and re-tested with 0 failed pages ([postmortem 01](docs/infra/postmortem-01.md)); **phone-alert and AI-outage scenarios still to run** ([run sheet](docs/infra/game-day-plan.md), #56) |
| Defense deck and infographics | `presentation/` | deck (`final_presentation.pdf`, 10 slides) and the three summaries written; rehearsal and real-run evidence still to add ([status](presentation/README.md)) |

Every change goes through a labeled GitHub Issue and its commit says `Closes #<n>`. See `CLAUDE.md` for the rules, [`docs/process/`](docs/process/README.md) for the PM, Engineer and QA roles and the commit-to-issue map, and `docs/agents/ORCHESTRATOR.md` for the agent flow.

## Stack

Next.js 16 (App Router) · React 19 · Tailwind 4 · PostgreSQL 16 + pgvector · a Postgres job queue and a separate worker process · OpenAI over `fetch` (or an offline mock provider when no key is set).

## Run locally

Requirements: Node 22, PostgreSQL 16 with the `pgvector` extension.

```bash
npm install
cp .env.example .env.local        # set ENCRYPTION_KEY (see the comment in the file) and DATABASE_URL
npm run db:migrate
npm run db:seed                   # optional: sample bot, prints its admin link
npm run dev:all                   # web on :3000 + worker
npm run ai:check                  # if the bot or the landing demo says "Something went wrong": calls each model and prints the provider's own error
```

Without `OPENAI_API_KEY` the app runs with a deterministic offline provider (simple rules over your price list, FAQ and knowledge base), so everything can be tried without any external service.

The "Create bot" page is a chat: the assistant asks about the business, services and prices, hours, address and phone, fills a card live, and builds the bot from the answers. With an AI key the model chooses the questions; without one a fixed set of questions is used.

### Using Google Gemini instead of OpenAI

Get a key at https://aistudio.google.com/apikey and put this in `.env`:

```
LLM_PROVIDER=openai
OPENAI_API_KEY=<your Gemini key>
OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
DEFAULT_MODEL=gemini-3.5-flash-lite
EMBEDDING_MODEL=gemini-embedding-001
```

(Voice-message transcription is OpenAI-only and stays off with Gemini.)

This single-provider setup still works. For several providers at once with automatic fallback, use the dedicated keys below instead.

### Telegram on your own computer

On `localhost` the app uses **polling**: the worker (`npm run dev:all` starts it) asks Telegram for new messages every ~1.5 seconds, so no tunnel or public URL is needed. On a public HTTPS `APP_URL` it switches to webhooks automatically. Force one with `TELEGRAM_MODE=polling` or `TELEGRAM_MODE=webhook`.

### Run with Docker

```bash
docker build --target worker -t slotflow-worker:local .
docker build --target web    -t slotflow-web:local .
docker compose up            # Postgres + migrations + web on :3000 + worker
```

The compose file uses the mock AI and a throwaway encryption key, so it needs no secrets. Two images come from one `Dockerfile`:

| Image | Contents | Size | Runs |
|---|---|---|---|
| `slotflow-web` | Next.js standalone server, static assets | ~410 MB | `node server.js` on :3000, health `/api/live` and `/api/ready` |
| `slotflow-worker` | esbuild bundle of the worker and the migration runner, production `node_modules` without Next.js/React | ~400 MB | `node dist/worker.mjs`, health on :8081 (`/live`, `/ready`); `node dist/migrate.mjs` for migrations |

Both images run as the unprivileged `node` user, use a digest-pinned `node:22-alpine` base, and contain no `.env` files. On SIGTERM the web server stops taking connections and finishes in-flight requests (Next exits with 143 by design), and the worker finishes its current batch and exits with 0.

## Configuration

See `.env.example`. The important ones:

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `ENCRYPTION_KEY`, `APP_URL` | required; `APP_URL` must be public HTTPS for Telegram webhooks |
| `OPENAI_API_KEY`, `DEFAULT_MODEL` | real AI replies (low-cost default model) |
| `GEMINI_API_KEY` | enables the Gemini models (Google) in the model picker |
| `OPENROUTER_API_KEY` | enables the OpenRouter models (free Nemotron, Gemma, Muse) in the model picker |
| `GROQ_API_KEY` | enables the Groq models (GPT-OSS, Qwen) in the model picker |

A model appears in the picker only if its provider key is set. If the chosen model fails (rate limit, timeout, outage, bad key) the next available model answers instead, and the failing model is skipped for a while; the message trace records `requestedModel` and the `model` that actually answered. Embeddings and voice transcription still use the OpenAI-style endpoint (`OPENAI_API_KEY` / `OPENAI_BASE_URL`).

| `DAILY_AI_REPLY_QUOTA` | free daily AI replies per bot (default 200) |
| `MAX_BOTS_PER_IP_PER_DAY`, `AI_KILL_SWITCH` | abuse protection |
| `NOTIFY_BOT_TOKEN`, `NOTIFY_BOT_USERNAME`, `NOTIFY_BOT_WEBHOOK_SECRET` | platform Telegram bot for owner alerts; then run `npm run notify:setup` (on localhost only `NOTIFY_BOT_TOKEN` is needed; the worker polls it) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile; otherwise a built-in proof-of-work CAPTCHA is used |

Secrets are never committed (`.env*` is git-ignored except `.env.example`).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run worker` / `npm run dev:all` | web, worker, both |
| `npm run build` | i18n check + production build |
| `npm run ai:check` | one tiny call per AI model the app would use; prints the provider's error (bad key, unknown model, network) and never the key |
| `npm run db:migrate` | apply `db/migrations/*.sql` once each |
| `npm run build:worker` | bundle the worker and migration runner into `dist/` (used by the worker image) |
| `npm run i18n:check` | verify en/kk/ru have identical shape and placeholders |
| `npm run typecheck`, `npm run lint` | static checks |
| `npm test` | engine tests (needs the `slotflow_test` database with migrations applied) |

Tests: `createdb slotflow_test`, `npm run db:migrate -- --url postgres://postgres:postgres@localhost:5432/slotflow_test`, then `npm test`.

## Architecture

- `src/server/engine/` – message pipeline: ingest → debounce → context building (rules, instruction, facts, hours, prices, FAQ, RAG) → LLM tool loop (save lead, handoff, schedule follow-up, booking, custom tools) → send. Every answer stores a trace shown as "Why this answer?".
- `src/server/channels/` – channel adapters (Telegram, WhatsApp, Instagram, Messenger, Viber, email and the website widget).
- `src/server/admin-api.ts` – the owner API behind the dashboard; `/api/v1/*` exposes a documented subset; `/api/mcp` is an MCP server for ChatGPT/Claude (no deletion, customer messages need a code sent to the owner's Telegram).
- `src/worker/` – job runner: replies, follow-ups, knowledge indexing, notifications, webhooks, 90-day maintenance.
- `src/i18n/` – typed dictionaries; `src/content/` – niche pages, docs, blog, legal texts in all three languages.

## Not implemented (yet)

Google Calendar OAuth (an iCal feed is provided instead) and other CRMs beyond amoCRM and Bitrix24. Landing counters are real data from the database. SlotFlow takes no payments by design: bookings are logged and the owner is notified instead.

## Deploy notes

Run the web process and the worker (`npm run worker`) against the same database, behind HTTPS. Set `APP_URL`, run `npm run db:migrate` on each release, and `npm run notify:setup` once for the notification bot.

## Website chat widget

Dashboard → Channels → "Website chat" creates a public key and an embed snippet:

```html
<script src="https://YOUR-APP/widget.js" data-key="PUBLIC_KEY" async></script>
```

The script (`public/widget.js`) adds a chat button; the chat itself is the page `/widget/<key>` shown in an iframe (the only page allowed to be framed). Visitors are identified by a random session id kept in their browser; replies are read by polling `/api/widget/<key>`. Needs `npm run db:migrate` (migration `002_web_channel.sql`) and the worker running, like any other channel.

## Email channel

Dashboard → Channels → "Email": enter the business mailbox address and its password (Gmail, Yandex, Mail.ru, iCloud, Outlook/Hotmail, Yahoo are autofilled; for your own domain open "Advanced" and set the IMAP/SMTP hosts). Gmail, Yandex, iCloud and Mail.ru need an *app password* (not the normal login password) and IMAP enabled in the mailbox settings.

How it works: the worker checks the inbox over IMAP every `EMAIL_POLL_SECONDS` (default 30) and answers through SMTP in the same thread (`Re:` subject, `In-Reply-To`/`References`). Rules:

- Only mail that arrives **after** connecting is answered; the existing inbox is never read or touched.
- Newsletters, bounces, auto-replies, mailing lists and the mailbox's own mail are ignored; replies carry `Auto-Submitted: auto-replied`.
- Quoted history is stripped; attachments are not read; at most 30 mails per sender per day.
- No reminder / follow-up emails are sent. The mailbox password is stored encrypted (`ENCRYPTION_KEY`).
- On a login failure the dashboard shows the error and polling backs off for 5 minutes.

Needs `npm install` (imapflow, mailparser, nodemailer), `npm run db:migrate` (migration `003_email_channel.sql`) and the worker running. Mail hosts on private/loopback addresses are refused in production unless `EMAIL_ALLOW_PRIVATE_HOSTS=1`.

## WhatsApp channel (official Cloud API)

Dashboard → Channels → "WhatsApp". Uses Meta's WhatsApp Business Cloud API (free to set up; Meta charges only for messages the business starts, which this bot never does).

1. At developers.facebook.com create an app of type "Business" and add the WhatsApp product.
2. WhatsApp → API Setup: copy the **Phone number ID**. Create a permanent token (Business settings → System users → Generate token, permission `whatsapp_business_messaging`). App settings → Basic: copy the **App secret**.
3. Paste the three values in the dashboard and press Connect (the token is checked with Meta right away; token and secret are stored encrypted).
4. WhatsApp → Configuration → Webhook: paste the **Callback URL** and **Verify token** shown in the dashboard and subscribe to the `messages` field.

The webhook (`/api/whatsapp/<channelId>`) must be reachable from the internet over https, so `APP_URL` has to be a public address (for local testing use a tunnel such as ngrok or cloudflared). Every call is checked against the app secret (`X-Hub-Signature-256`).

Rules the bot follows: it only answers people who wrote first, and only within 24 hours of their last message (WhatsApp's customer-service window) — follow-up reminders that would fall outside the window are not scheduled. Voice messages, photos and documents are understood; reactions and other types are ignored. No database migration is needed for WhatsApp. `META_API_BASE` (default Meta's Graph API; `WHATSAPP_API_BASE` still works) exists for tests.

## Instagram and Facebook Messenger

Dashboard → Channels → "Instagram" and "Facebook Messenger". Both use Meta's Graph API with the same setup as WhatsApp (one Meta app can serve all three):

- **Messenger:** add the Messenger product, connect your Facebook Page and generate its access token. You need the **Page ID**, the **Page access token** and the app's **App secret**.
- **Instagram:** the account must be Professional (Business/Creator) and linked to a Facebook Page; add the Instagram product (API setup with Facebook login), generate the Page access token. You need the **Instagram account ID**, the **Page access token** and the **App secret**. In the Instagram app, allow access to messages for connected tools.
- Paste the values in the dashboard (they are checked with Meta right away and stored encrypted), then in the Meta app's Webhooks settings paste the **Callback URL** (`/api/meta/<channelId>`) and **Verify token** shown in the dashboard and subscribe to `messages` (Messenger: also `messaging_postbacks`).

Same rules as WhatsApp: the webhook needs a public https `APP_URL`, every call is verified with the app secret, the bot only answers people who wrote first and only within 24 hours of their last message (so no reminders are planned outside that window), photos / voice / files are understood, and stories, reels and reactions are ignored. While the Meta app is in Development mode only people with a role in the app can message it; real customers need the app switched to Live (Meta's app review for `pages_messaging` / `instagram_manage_messages` applies). Needs `npm run db:migrate` (migration `004_messenger_channel.sql`).

## WhatsApp on a personal number (QR code)

Dashboard → Channels → "WhatsApp — personal number (QR code)". The owner links SlotFlow as a *linked device* by scanning a QR code (WhatsApp → Settings → Linked devices), exactly like WhatsApp Web; no Meta account is needed. It uses the unofficial library `@whiskeysockets/baileys` (pinned, optional dependency) and **is against WhatsApp's terms: the number can be restricted or banned.** The dashboard shows this and requires an acknowledgement before the QR code appears.

How it works: the WebSocket session lives in the **worker** (`npm run dev:all` / `npm run worker`), which must run permanently. The login keys are stored encrypted (`ENCRYPTION_KEY`) in table `wa_auth`, so a restart does not need a new scan. One worker holds a session at a time (a lease on the channel row); WhatsApp disconnects a session that is opened twice.

Safety rules built in: only people who wrote first are answered; no follow-up reminders; groups, broadcasts, statuses and old/history messages are ignored; replies are paced like a human (typing indicator, 10-40 s); at most 250 messages per hour; the phone keeps its push notifications (the session does not mark itself "online"). When the owner types in a chat from the phone, the bot switches that conversation to human mode until it is handed back in Dialogs. Voice messages, photos and documents are understood.

Settings: `WHATSAPP_QR_ENABLED=0` switches the feature off (for a public server you may prefer this), `WHATSAPP_QR_MAX_SESSIONS` (default 20) limits how many numbers one worker holds. Needs `npm install` and `npm run db:migrate` (migration `005_whatsapp_qr.sql`). The library's signal dependency (`libsignal`) is installed from GitHub over https and is GPL-3.0 licensed; keep that in mind if you distribute the software.

## Google Sheets

Dashboard → Integrations → "Google Sheets". Every lead is written as a row into the owner's own Google spreadsheet and the same row is updated when the lead changes (created by the bot, edited or re-statused in the dashboard). No Google Cloud project or OAuth is needed: SlotFlow generates a small Google Apps Script (with a per-project secret) that the owner pastes into Extensions → Apps Script and deploys as a Web app (Execute as: Me, access: Anyone). The owner pastes the resulting `…/exec` URL; SlotFlow sends a test call, stores the URL, and sends all existing leads.

Details: rows are matched by lead ID (column A), so re-sending never duplicates; cells are written as plain text (a phone starting with `+` or text starting with `=` stays literal); the header row and sheet name follow the project's language; leads from the dashboard test chat are skipped; failed sends are retried by the job queue and the last error is shown in the panel. Only the URL host `script.google.com` is accepted and redirects are followed only to Google domains. Only leads are sent (not bookings or chats). Needs `npm run db:migrate` (migration `006_google_sheets.sql`) and the worker running.

## amoCRM

Dashboard → Integrations → "amoCRM". Every lead becomes a **contact (name, phone) and a deal** in the owner's amoCRM, with a note containing the request, channel and details. The deal is updated when the lead changes (name, phone, status); a returning customer's new lead reuses their contact. SlotFlow statuses map to pipeline stages: new → first stage, in progress → second stage, won / lost → amoCRM's fixed "Closed – won / lost" stages (142 / 143); the owner can pick the pipeline and each stage in the dashboard.

Setup for the owner (no OAuth app on our side): in amoCRM create a **private integration** (Settings → Integrations), allow access to contacts and deals, create a **long-lived token** on its "Keys and access" tab and paste the account address (`name.amocrm.ru`, `.amocrm.com` or `.kommo.com`) and the token in the dashboard. The token is stored encrypted (`ENCRYPTION_KEY`) and never returned by the API; only those three hostnames are accepted and redirects are never followed. Existing (non-test) leads are sent when connecting; "Send all leads again" updates existing deals and creates missing ones. Changes made in amoCRM are not copied back. Failed sends (including amoCRM's rate limit) are retried by the job queue and the last error is shown in the panel. Needs `npm run db:migrate` (migration `007_amocrm.sql`) and the worker running.

## Bitrix24

Dashboard → Integrations → "Bitrix24" (cloud Bitrix24 only). The owner creates an **inbound webhook** in Bitrix24 (Developer resources → Other → Inbound webhook) with access to **CRM** and pastes its address (`https://<account>.bitrix24.<ru|com|kz|…>/rest/<user>/<code>/`); no app registration is needed. Two modes, chosen in the dashboard: **CRM leads** (classic CRM; name, phone, title, comment with request / channel / details, source "SlotFlow") or **contact + deal** ("Simple CRM" without leads; one contact per customer, deals in a chosen pipeline). The record is updated when the lead changes; SlotFlow statuses map to Bitrix24 statuses / stages (defaults are picked from the account's own stages, the owner can change them). A changed phone replaces the stored number instead of adding a second one.

The webhook address contains the secret code, so it is stored encrypted (`ENCRYPTION_KEY`) and never returned by the API; only `*.bitrix24.*` hosts are accepted and redirects are never followed. Customer text is HTML-escaped in comments. Existing (non-test) leads are sent when connecting (spread out because Bitrix24 allows about 2 requests a second); "Send all leads again" updates existing records and creates missing ones. Changes made in Bitrix24 are not copied back. Failed sends (including the rate limit) are retried by the job queue and the last error is shown in the panel. Needs `npm run db:migrate` (migration `008_bitrix24.sql`) and the worker running.

## Contributing

Every change starts from a labeled GitHub Issue (use the templates; labels such as `feature`, `bug`, `spec`, `infra`, `security`, `ai-agent`, `skills`, `load-test`, `phone-triggered`). Work on a branch and open a pull request that says `Closes #<issue>`; the PR template lists the evidence expected (tests, screenshots, spec/ADR updates). Run `npm run typecheck && npm run lint && npm test` before pushing. Secrets never go into git: only `.env.example` is tracked and CI scans the full history with gitleaks. See `CLAUDE.md` for the conventions and `CHANGELOG.md` for what shipped.
