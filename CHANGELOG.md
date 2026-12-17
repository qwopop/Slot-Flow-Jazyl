# Changelog

User-visible changes, newest first. Every entry links to the GitHub Issue it shipped under once issue tracking is in use (from 2026-12-10 onwards).

## 2026-12-17

### Fixed
- **Bookings after hours and at any minute:** the bot now books customers who write outside working hours (for example at 23:34 for tomorrow at 10:30) instead of only saying a manager will confirm, even when the bot instructions say to collect requests at night. Any start time inside working hours that does not overlap another booking can be booked, not only the slot grid: 10:30 works with 60-minute slots (#375).
- **Bot bookings:** with online booking turned on, the bot now records a booking (Bookings tab, calendar feed, booking notification) when a customer asks for a day and time. Before, it saved the request as a lead and nothing appeared under Bookings. When the asked time is not a free slot (for example 10:30 with 60-minute slots), the bot offers the nearest free times and books the one the customer picks. A time that has already passed can no longer be booked (#365).
- **Website links and files in the knowledge base:** adding a link or file no longer fails with "openai /embeddings 401: Incorrect API key". The server's OpenRouter key was being sent to OpenAI; it now goes to OpenRouter. The error text shown in the dashboard no longer includes any part of an API key (#363).
- **Website chat on a local test page:** the chat now opens when the page that embeds it is opened as a file on the owner's computer (`file:///...`), which is how most owners first try the embed code. Before, the button appeared but the panel said "refused to connect". Every other page still cannot be framed by other sites (#350).

### Added
- **ChatGPT connector with OAuth:** the MCP connector can now be added in ChatGPT (and other MCP clients) with **OAuth** instead of a pasted token. ChatGPT opens a SlotFlow page where the owner picks one of the bots saved in the browser, or pastes its admin link, and allows or denies; the page is in English, Kazakh and Russian. The access this gives works only for the connector, not the dashboard or the REST API, lasts an hour and renews itself, and ends for every app when the owner rotates the bot's admin link. Pasting the admin token as a bearer token still works (#357).
- **Back to top:** the footer of the public pages, the landing page included, ends with a "Back to top" link (English, Kazakh, Russian) that scrolls smoothly to the top, for visitors reading the long landing page on a phone. Requested from a phone message three times (#286, #287) and shipped under #294.
- **Bot reply time in analytics:** two new tiles show the median and 90th percentile time from a customer message to the bot's reply. A message counts only when the bot answered first, not with a follow-up, and within 24 hours, so replies the owner sent from the messenger app do not stretch the figures. The existing median response time is unchanged (#280).
- **Help text on every analytics tile:** each figure says what it counts and over which period, as a tooltip on hover, as a caption when the tile has keyboard focus, and to screen readers, in English, Kazakh and Russian (#281).

### Fixed
- **Bot settings keep your edits:** the General panel (AI model, languages, time zone, bot status) now has its own Save. A "You have unsaved changes · Save all" bar stays on screen while anything on the settings page is edited but not saved, and reloading or closing the tab asks first. Before, the last Save on the page saved only the FAQ, so a changed model, night behaviour or business facts went back to the old values on refresh (#351).

## 2026-12-16

### Added
- **Landing first screen:** the top of the home page is now one full screen of an Almaty-style skyline. While the clock runs from 20:00 to 23:45, the sun sets behind the mountains, the city turns to night and its windows go dark, and three customer chats (Russian, Kazakh, English) get answered one after another. The new headline is "Answers your customers while you sleep" in all three languages, and on the home page the menu floats over the sky as a rounded bar. The screen fits any window without zooming, plays once and stays still for people who prefer reduced motion. Everything below it and every other page are unchanged (#257).
- **Leads as CSV:** the Leads tab has a "Download CSV" button next to the Excel export, and the owner REST API has `GET /api/v1/leads/export.csv`. The file holds date, name, phone, request, status and channel in the owner's language, opens with Cyrillic and Kazakh letters intact in Excel (UTF-8 with a BOM), and turns cells that start like a formula into text (#232).
- **Agency plan on the pricing section:** a full-width "For agencies" row under the three plans shows 15,000 ₸ per client account a month, with a "Join the pilot" button that records the click and the contact the same way the other plans do. Nobody is charged (#237).

### Changed
- **Landing first screen as a card:** the night-city first screen now sits as a rounded card with a small gap from the window edges (24 px corners, 18 px on phones) and still fits the window on load; the floating menu above it is slightly see-through, so the page shows through it softly as you scroll (#261, #263).
- **Faster bot replies under load:** the worker now keeps up to `WORKER_CONCURRENCY` jobs (default 8) running and starts the next one as soon as a slot frees, instead of waiting for a whole batch. In the local 25K load test, bot reply p95 fell from 16 s to 4 s with the same load (#42).

### Fixed
- **Landing page below the first screen:** back to the version the product owner approved, with the three cards, the night counter card, the full niche grid, the free-plan block and the dashboard preview in the final call to action. A landing redesign that had not been approved reached the live site with the last deploy; it is taken out, including its heading font and site-wide style changes, and kept on its own branch. The new night-skyline first screen stays (#259).

## 2026-12-15

### Added
- **Agency white-label:** a pilot agency opens bot creation from its link (`/create?agency=<code>`, code issued by the team) and gets a bot with no SlotFlow branding: no SlotFlow header, footer or logo on the creation page and the bot's dashboard, the business name in the browser tab, and no "Made with SlotFlow" in the website chat. Asked for by 4 of the 18 agencies we interviewed; other bots are unchanged (#216).

## 2026-12-12

### Added
- **Skills:** the `add-channel` and `add-integration` skills now ship a helper script each (`scripts/check-channel.mjs`, `scripts/check-integration.mjs`) that lists every wiring point still missing for a new channel or integration and exits 1 until none is; both are tested (#167).
- **AI diagnosis:** `npm run ai:check` calls each model the app would use and prints the provider's own error (bad key, unknown model, blocked network), or says the offline AI is in use and why. Added because the landing demo only shows "Something went wrong" for every model failure (#120).
- **Loading:** the turning logo also shows when you move between pages that take a moment to open (for example Create bot), while a bot is being created, and on the status page until its checks answer (#116).
- **Loading:** the brand logo now turns like a coin while the dashboard, its tabs, lead and booking lists, analytics and dialogs load, instead of plain text; the text stays for screen readers and the turning stops for people who prefer reduced motion (#114).
- **Brand:** new logo and favicon (chat-bubble robot on dark green) in the site header, footer, browser tab and Apple touch icon (#112).
- **MCP:** every tool has a title and full behaviour hints (`update_prompt` is marked destructive); `list_conversations`, `list_leads` and `list_unanswered` take `limit` / `offset` and return `{total, count, offset, has_more, next_offset, items}` instead of a bare array (#104).
- **Airtable:** every lead becomes a record in the owner's own Airtable table and is updated when the lead changes; connect with a base ID, table name and personal access token (stored encrypted). Tested against a fake Airtable API, not the live service (#99).
- **Viber channel:** connect a Viber bot by pasting its token; customers' text, photos, files and locations are answered by the AI. Webhook calls are signature-checked, the token is stored encrypted. Tested against a fake Viber API, not the live service (#97).
- **Plans:** the landing page shows a free plan and two paid plans (Pro, Business) in English, Kazakh and Russian. A click on a paid plan opens a short "join the pilot" form. Nothing is charged; the prices are test values until the pricing decision (#38).
- **Funnel:** UTM parameters are captured on the landing page and carried through bot creation; anonymous events for landing view, bot created, channel connected, first customer reply and activity on day 1, 3 and 7, with a report per step and per source (#39).
- **Growth loop:** the website chat shows a small "Made with SlotFlow" link that opens the landing page with `utm_source=widget` (#40).
- **Agent graph:** bug runs now prove the fix with the test written first (it must fail on an assertion, stay unchanged and pass after the fix), and the red-team review is a node of its own in the graph, with concrete probes and its findings in the PR (#64, #65).
- **On-call:** an AI On-Call Responder that attaches a read-only diagnosis (suspected cause, affected endpoint, recent commit diff, rollback or fix) to every production page alert (#63).
- **Load testing:** a configurable k6 simulator with four weighted personas and real Chromium visitors (#54).

### Fixed
- **Pricing:** after pressing "Join the pilot" the form is brought into view and gets keyboard focus (it opened off-screen on phones), and the chosen plan is exposed to screen readers (#106).
- **Viber:** connecting while Viber is unreachable said the token was rejected; it now says Viber could not be reached (#103).
- **Viber:** two different customer messages could be treated as one (the message token is a 64-bit number), so the second got no answer; and a failed reconnect with a new token replaced the working connection. Both found by a code review and fixed test-first (#101).

## 2026-12-11

### Added
- **Infrastructure:** Helm chart for web and worker with dev and prod namespaces, probes, autoscaling and disruption budgets (#45); Postgres 16 with pgvector through CloudNativePG, PgBouncer pooler and a migration Job before every rollout (#49); Traefik edge with TLS from cert-manager, per-IP rate limits, body size caps, compression and security headers (#46); Terraform for Azure AKS, ACR, Key Vault, backup storage, budget alerts and Cloudflare DNS (#44, #53).
- **Observability:** OpenTelemetry Collector, Prometheus, Grafana, Loki and Tempo; SlotFlow RED/USE and CloudNativePG dashboards; SLO alert rules with Telegram delivery (#51, #52). Runbooks for every alert.

## 2026-12-10

### Added
- **Channels:** website chat widget, email (IMAP + SMTP), WhatsApp Cloud API, Instagram and Messenger, WhatsApp on a personal number (QR code).
- **Integrations:** Google Sheets, amoCRM, Bitrix24 — leads sync automatically when they are created or edited.
- **Models:** Gemini, OpenRouter (free models) and Groq alongside OpenAI, with automatic fallback to another model when one fails or is rate-limited. The model picker shows only models that can actually be served.
- **Exports:** leads and bookings download as formatted Excel files (real dates, translated statuses, header filter).
- **Knowledge base:** click-or-drag upload area (several files at once).
- **Leads:** name capture from short messages; name, phone and request are editable in the dashboard.
- **Bookings:** free times are listed as `09:00-09:30`.
- **Notifications:** the Telegram notification bot works on localhost (polling).

### Changed
- Redesigned bot dashboard: icon sidebar, soft cards, new Dialogs list with search and filters.
- Dashboard loads faster (lazy tabs, background refresh); long chats scroll inside the panel.
- Shorter sidebar labels in Russian and Kazakh so every tab fits on one line.
- Landing page lists all connected channels and integrations.

### Fixed
- Bot creation no longer burns the daily quota when it fails.
