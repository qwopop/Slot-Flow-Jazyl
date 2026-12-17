# Data model

> Generated from the database schema by `npm run docs:data-model` (after `npm run db:migrate`). Do not edit by hand: `tests/data-model.test.ts` fails when this file is out of date. Purposes live in `scripts/lib/data-model.ts`.

PostgreSQL 16 with the `pgvector` and `pgcrypto` extensions. 37 tables.

Schema version: 016 (latest migration `016_oauth.sql`).

## Relationships

```mermaid
erDiagram
  projects ||--o{ airtable : "project_id"
  leads ||--o{ airtable_links : "lead_id"
  projects ||--o{ airtable_links : "project_id"
  projects ||--o{ amocrm : "project_id"
  leads ||--o{ amocrm_links : "lead_id"
  projects ||--o{ amocrm_links : "project_id"
  projects ||--o{ audit_log : "project_id"
  projects ||--o{ bitrix24 : "project_id"
  leads ||--o{ bitrix24_links : "lead_id"
  projects ||--o{ bitrix24_links : "project_id"
  conversations ||--o{ bookings : "conversation_id"
  customers ||--o{ bookings : "customer_id"
  projects ||--o{ bookings : "project_id"
  projects ||--o{ channels : "project_id"
  channels ||--o{ conversations : "channel_id"
  customers ||--o{ conversations : "customer_id"
  projects ||--o{ conversations : "project_id"
  projects ||--o{ custom_tools : "project_id"
  projects ||--o{ customers : "project_id"
  projects ||--o{ faq_items : "project_id"
  conversations ||--o{ followup_jobs : "conversation_id"
  projects ||--o{ followup_jobs : "project_id"
  projects ||--o{ google_sheets : "project_id"
  knowledge_documents ||--o{ knowledge_chunks : "document_id"
  projects ||--o{ knowledge_chunks : "project_id"
  projects ||--o{ knowledge_documents : "project_id"
  conversations ||--o{ leads : "conversation_id"
  customers ||--o{ leads : "customer_id"
  projects ||--o{ leads : "project_id"
  conversations ||--o{ messages : "conversation_id"
  projects ||--o{ messages : "project_id"
  projects ||--o{ notification_destinations : "project_id"
  projects ||--o{ notifications : "project_id"
  oauth_clients ||--o{ oauth_codes : "client_id"
  projects ||--o{ oauth_codes : "project_id"
  oauth_clients ||--o{ oauth_tokens : "client_id"
  projects ||--o{ oauth_tokens : "project_id"
  projects ||--o{ pending_confirmations : "project_id"
  projects ||--o{ price_items : "project_id"
  conversations ||--o{ unanswered_questions : "conversation_id"
  projects ||--o{ unanswered_questions : "project_id"
  projects ||--o{ usage_counters : "project_id"
  channels ||--o{ wa_auth : "channel_id"
  projects ||--o{ webhooks : "project_id"
```

## Invariants

These hold for every row and are enforced by the schema (constraints below) or by the code paths named here.

1. **Tenant isolation.** Every business row carries `project_id`; every owner query filters by the project resolved from the admin token. Deleting a project cascades to all its data.
2. **No credentials in clear text.** Bot tokens, mailbox passwords, amoCRM tokens, Bitrix24 webhooks, the Google Sheets script URL and secret, WhatsApp auth and the owner's own AI key are stored with AES-256-GCM (`src/server/crypto.ts`); the admin token and IPs are stored only as hashes.
3. **One answer per customer message.** `conversations.reply_lock_until` is taken before a reply is generated; `last_answered_in_at` marks the newest customer message already answered; the job queue deduplicates by `idempotency_key`.
4. **Quota is reserved before the model is called** (`usage_counters.ai_replies`, atomic upsert) and refunded when generation fails.
5. **Bookings are only created for free slots.** `createBooking` in `src/server/engine/booking.ts` takes a per-project advisory lock, re-computes the free slots and refuses `slot_not_available`, so simultaneous requests cannot both win; cancelled bookings free the slot. This is enforced in code, not by a table constraint, so any new code that inserts into `bookings` must go through `createBooking`.
6. **A channel identity belongs to one bot** (unique external ids per channel type), so one Telegram token / mailbox / WhatsApp number cannot be attached to two projects.
7. **Migrations are forward-only**; `schema_migrations` records what ran.

## Tables

- [`airtable`](#airtable)
- [`airtable_links`](#airtable_links)
- [`amocrm`](#amocrm)
- [`amocrm_links`](#amocrm_links)
- [`audit_log`](#audit_log)
- [`bitrix24`](#bitrix24)
- [`bitrix24_links`](#bitrix24_links)
- [`bookings`](#bookings)
- [`channels`](#channels)
- [`conversations`](#conversations)
- [`custom_tools`](#custom_tools)
- [`customers`](#customers)
- [`faq_items`](#faq_items)
- [`followup_jobs`](#followup_jobs)
- [`funnel_events`](#funnel_events)
- [`google_sheets`](#google_sheets)
- [`heartbeats`](#heartbeats)
- [`jobs`](#jobs)
- [`knowledge_chunks`](#knowledge_chunks)
- [`knowledge_documents`](#knowledge_documents)
- [`leads`](#leads)
- [`messages`](#messages)
- [`notification_destinations`](#notification_destinations)
- [`notifications`](#notifications)
- [`oauth_clients`](#oauth_clients)
- [`oauth_codes`](#oauth_codes)
- [`oauth_tokens`](#oauth_tokens)
- [`pending_confirmations`](#pending_confirmations)
- [`pilot_requests`](#pilot_requests)
- [`price_items`](#price_items)
- [`projects`](#projects)
- [`rate_limits`](#rate_limits)
- [`schema_migrations`](#schema_migrations)
- [`unanswered_questions`](#unanswered_questions)
- [`usage_counters`](#usage_counters)
- [`wa_auth`](#wa_auth)
- [`webhooks`](#webhooks)

### airtable

Airtable integration per project: personal access token (encrypted), base and table of the owner.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; PK |
| `token_enc` | text | no |  |  |
| `base_id` | text | no |  |  |
| `table_name` | text | no |  |  |
| `last_error` | text | yes |  |  |
| `last_sync_at` | timestamptz | yes |  |  |
| `synced_count` | int | no | `0` |  |
| `created_at` | timestamptz | no | `now()` |  |

### airtable_links

Maps a lead to its Airtable record id.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `lead_id` | uuid | no |  | FK → leads(id) ON DELETE CASCADE; PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `base_id` | text | no |  |  |
| `record_id` | text | no |  |  |
| `updated_at` | timestamptz | no | `now()` |  |

Indexes:

- `INDEX ON airtable_links USING btree (project_id)`

### amocrm

amoCRM integration per project: account address, encrypted token, pipeline and stage mapping.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; PK |
| `base_url` | text | no |  |  |
| `token_enc` | text | no |  |  |
| `account_name` | text | yes |  |  |
| `pipeline_id` | bigint | yes |  |  |
| `status_map` | jsonb | no | `'{}'::jsonb` |  |
| `last_error` | text | yes |  |  |
| `last_sync_at` | timestamptz | yes |  |  |
| `synced_count` | int | no | `0` |  |
| `created_at` | timestamptz | no | `now()` |  |

### amocrm_links

Maps a lead / customer to its amoCRM deal and contact ids (so edits update instead of duplicate).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `lead_id` | uuid | no |  | FK → leads(id) ON DELETE CASCADE; PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `account` | text | no |  |  |
| `amo_lead_id` | bigint | no |  |  |
| `amo_contact_id` | bigint | yes |  |  |
| `contact_sig` | text | yes |  |  |
| `updated_at` | timestamptz | no | `now()` |  |

Indexes:

- `INDEX ON amocrm_links USING btree (project_id)`

### audit_log

Security-relevant actions per project (who, what, hashed IP).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | `nextval('audit_log_id_seq'::regclass)` | PK |
| `project_id` | uuid | yes |  | FK → projects(id) ON DELETE CASCADE |
| `actor` | text | no |  |  |
| `action` | text | no |  |  |
| `details` | jsonb | no | `'{}'::jsonb` |  |
| `ip_hash` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

Indexes:

- `INDEX ON audit_log USING btree (project_id, created_at DESC)`

### bitrix24

Bitrix24 integration per project: inbound webhook (encrypted), lead or deal mode and mapping.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; PK |
| `webhook_enc` | text | no |  |  |
| `host` | text | no |  |  |
| `entity` | text | no | `'lead'::text` |  |
| `pipeline_id` | text | yes |  |  |
| `status_map` | jsonb | no | `'{}'::jsonb` |  |
| `last_error` | text | yes |  |  |
| `last_sync_at` | timestamptz | yes |  |  |
| `synced_count` | int | no | `0` |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((entity = ANY (ARRAY['lead'::text, 'deal'::text])))`

### bitrix24_links

Maps a lead / customer to its Bitrix24 lead / deal / contact ids.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `lead_id` | uuid | no |  | FK → leads(id) ON DELETE CASCADE; PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `account` | text | no |  |  |
| `entity` | text | no |  |  |
| `remote_id` | bigint | no |  |  |
| `contact_id` | bigint | yes |  |  |
| `contact_sig` | text | yes |  |  |
| `updated_at` | timestamptz | no | `now()` |  |

Indexes:

- `INDEX ON bitrix24_links USING btree (project_id)`

### bookings

Appointments made through the bot. No payments: bookings are logged and the owner is notified.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `conversation_id` | uuid | yes |  | FK → conversations(id) ON DELETE SET NULL |
| `customer_id` | uuid | yes |  | FK → customers(id) ON DELETE SET NULL |
| `service` | text | yes |  |  |
| `customer_name` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `starts_at` | timestamptz | no |  |  |
| `ends_at` | timestamptz | no |  |  |
| `status` | text | no | `'confirmed'::text` |  |
| `calendar_event_id` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((status = ANY (ARRAY['confirmed'::text, 'cancelled'::text])))`

Indexes:

- `INDEX ON bookings USING btree (project_id, starts_at)`

### channels

A connected way for customers to reach a bot: Telegram, website chat, email, WhatsApp (Cloud API or QR), Instagram, Messenger, plus the dashboard test chat. Credentials are stored encrypted (AES-256-GCM).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `type` | text | no |  |  |
| `credentials_enc` | text | yes |  |  |
| `external_name` | text | yes |  |  |
| `external_id` | text | yes |  |  |
| `webhook_secret` | text | yes |  |  |
| `status` | text | no | `'active'::text` |  |
| `last_error` | text | yes |  |  |
| `last_event_at` | timestamptz | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |
| `public_key` | text | yes |  |  |
| `config` | jsonb | no | `'{}'::jsonb` |  |

Checks:

- `CHECK ((status = ANY (ARRAY['active'::text, 'error'::text, 'disabled'::text])))`
- `CHECK ((type = ANY (ARRAY['telegram'::text, 'whatsapp'::text, 'whatsapp_qr'::text, 'instagram'::text, 'messenger'::text, 'viber'::text, 'web'::text, 'email'::text, 'test'::text, 'demo'::text])))`

Indexes:

- `UNIQUE INDEX ON channels USING btree (type, external_id) WHERE (external_id IS NOT NULL)`
- `INDEX ON channels USING btree (project_id)`
- `UNIQUE INDEX ON channels USING btree (public_key) WHERE (public_key IS NOT NULL)`

### conversations

One thread per (project, customer). Holds AI / human mode, flags (needs human, has lead, booked, test) and a per-conversation reply lock so two workers never answer twice.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; UNIQUE(project_id, customer_id) |
| `customer_id` | uuid | no |  | FK → customers(id) ON DELETE CASCADE; UNIQUE(project_id, customer_id) |
| `channel_id` | uuid | yes |  | FK → channels(id) ON DELETE SET NULL |
| `channel` | text | no |  |  |
| `mode` | text | no | `'ai'::text` |  |
| `needs_human` | boolean | no | `false` |  |
| `handoff_reason` | text | yes |  |  |
| `unread_count` | int | no | `0` |  |
| `has_lead` | boolean | no | `false` |  |
| `booked` | boolean | no | `false` |  |
| `opted_out` | boolean | no | `false` |  |
| `language` | text | yes |  |  |
| `summary` | text | yes |  |  |
| `is_test` | boolean | no | `false` |  |
| `last_message_at` | timestamptz | no | `now()` |  |
| `last_customer_message_at` | timestamptz | yes |  |  |
| `last_bot_reply_at` | timestamptz | yes |  |  |
| `last_answered_in_at` | timestamptz | yes |  |  |
| `reply_lock_until` | timestamptz | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |
| `meta` | jsonb | no | `'{}'::jsonb` |  |

Checks:

- `CHECK ((mode = ANY (ARRAY['ai'::text, 'human'::text])))`

Indexes:

- `INDEX ON conversations USING btree (project_id, last_message_at DESC)`

### custom_tools

Owner-defined HTTP tools the bot may call during a conversation.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; UNIQUE(project_id, name) |
| `name` | text | no |  | UNIQUE(project_id, name) |
| `description` | text | no |  |  |
| `url` | text | no |  |  |
| `method` | text | no | `'POST'::text` |  |
| `secret` | text | yes |  |  |
| `enabled` | boolean | no | `true` |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((method = ANY (ARRAY['GET'::text, 'POST'::text])))`
- `CHECK ((name ~ '^[a-z][a-z0-9_]{1,40}$'::text))`

### customers

A person who writes to a bot, identified by the channel's external id (chat id, email address, session id).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; UNIQUE(project_id, channel, external_id) |
| `channel` | text | no |  | UNIQUE(project_id, channel, external_id) |
| `external_id` | text | no |  | UNIQUE(project_id, channel, external_id) |
| `name` | text | yes |  |  |
| `username` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `language` | text | yes |  |  |
| `tags` | text[] | no | `'{}'::text[]` |  |
| `created_at` | timestamptz | no | `now()` |  |

### faq_items

The owner's question / answer pairs the bot may use.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `question` | text | no |  |  |
| `answer` | text | no |  |  |
| `sort` | int | no | `0` |  |

### followup_jobs

Scheduled reminders for customers who went silent (step, hint, run time, status).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `conversation_id` | uuid | no |  | FK → conversations(id) ON DELETE CASCADE |
| `step` | int | no |  |  |
| `hint` | text | yes |  |  |
| `run_at` | timestamptz | no |  |  |
| `status` | text | no | `'scheduled'::text` |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((status = ANY (ARRAY['scheduled'::text, 'sent'::text, 'cancelled'::text, 'skipped'::text])))`

Indexes:

- `INDEX ON followup_jobs USING btree (status, run_at)`

### funnel_events

Anonymous acquisition funnel: landing view, pricing click, bot created, channel connected, first customer reply, active on day 1 / 3 / 7. A random browser id and a project id only; no foreign key, so deleting an inactive bot keeps the history.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | `nextval('funnel_events_id_seq'::regclass)` | PK |
| `event` | text | no |  |  |
| `visitor_id` | text | yes |  |  |
| `project_id` | uuid | yes |  |  |
| `plan` | text | yes |  |  |
| `utm_source` | text | yes |  |  |
| `utm_medium` | text | yes |  |  |
| `utm_campaign` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((event = ANY (ARRAY['landing_view'::text, 'pricing_click'::text, 'bot_created'::text, 'channel_connected'::text, 'first_customer_reply'::text, 'active_d1'::text, 'active_d3'::text, 'active_d7'::text])))`
- `CHECK ((plan = ANY (ARRAY['free'::text, 'pro'::text, 'business'::text, 'agency'::text])))`
- `CHECK ((visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'::text))`

Indexes:

- `INDEX ON funnel_events USING btree (event, created_at)`
- `UNIQUE INDEX ON funnel_events USING btree (project_id, event) WHERE (project_id IS NOT NULL)`

### google_sheets

Google Sheets integration per project: Apps Script URL and shared secret (both encrypted), state and last sync.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; PK |
| `secret` | text | no |  |  |
| `url` | text | yes |  |  |
| `last_error` | text | yes |  |  |
| `last_sync_at` | timestamptz | yes |  |  |
| `synced_count` | int | no | `0` |  |
| `created_at` | timestamptz | no | `now()` |  |

### heartbeats

Liveness beats of background processes (the worker); read by /api/health.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `name` | text | no |  | PK |
| `beat_at` | timestamptz | no | `now()` |  |

### jobs

Postgres-backed job queue (claimed with FOR UPDATE SKIP LOCKED): replies, follow-ups, indexing, notifications, webhooks, WhatsApp sends, CRM / Sheets syncs.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | bigint | no | `nextval('jobs_id_seq'::regclass)` | PK |
| `type` | text | no |  |  |
| `payload` | jsonb | no | `'{}'::jsonb` |  |
| `run_at` | timestamptz | no | `now()` |  |
| `status` | text | no | `'pending'::text` |  |
| `attempts` | int | no | `0` |  |
| `max_attempts` | int | no | `5` |  |
| `idempotency_key` | text | yes |  |  |
| `last_error` | text | yes |  |  |
| `locked_at` | timestamptz | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |
| `traceparent` | text | yes |  |  |

Checks:

- `CHECK ((status = ANY (ARRAY['pending'::text, 'running'::text, 'done'::text, 'failed'::text])))`

Indexes:

- `INDEX ON jobs USING btree (status, run_at)`
- `UNIQUE INDEX ON jobs USING btree (idempotency_key) WHERE ((idempotency_key IS NOT NULL) AND (status = 'pending'::text))`

### knowledge_chunks

Text fragments of knowledge documents with their pgvector embedding (1536 dimensions) for similarity search.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `document_id` | uuid | no |  | FK → knowledge_documents(id) ON DELETE CASCADE |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `idx` | int | no |  |  |
| `content` | text | no |  |  |
| `embedding_model` | text | no |  |  |
| `embedding` | vector | no |  |  |

Indexes:

- `INDEX ON knowledge_chunks USING hnsw (embedding vector_cosine_ops)`
- `INDEX ON knowledge_chunks USING btree (project_id)`

### knowledge_documents

Files, links and pasted texts added to the knowledge base, with indexing status.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `kind` | text | no |  |  |
| `title` | text | no |  |  |
| `source` | text | yes |  |  |
| `raw_text` | text | yes |  |  |
| `status` | text | no | `'pending'::text` |  |
| `error` | text | yes |  |  |
| `chunk_count` | int | no | `0` |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((kind = ANY (ARRAY['file'::text, 'url'::text, 'text'::text])))`
- `CHECK ((status = ANY (ARRAY['pending'::text, 'indexing'::text, 'ready'::text, 'error'::text])))`

### leads

A sales lead captured from a conversation (name, phone, request, custom fields) with a status: new, in progress, won, lost.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `conversation_id` | uuid | yes |  | FK → conversations(id) ON DELETE SET NULL |
| `customer_id` | uuid | yes |  | FK → customers(id) ON DELETE SET NULL |
| `name` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `request` | text | yes |  |  |
| `fields` | jsonb | no | `'{}'::jsonb` |  |
| `status` | text | no | `'new'::text` |  |
| `created_at` | timestamptz | no | `now()` |  |
| `updated_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((status = ANY (ARRAY['new'::text, 'in_progress'::text, 'won'::text, 'lost'::text])))`

Indexes:

- `INDEX ON leads USING btree (project_id, created_at DESC)`

### messages

Every inbound and outbound message with its type, language, token usage, cost and the 'why this answer' trace.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `conversation_id` | uuid | no |  | FK → conversations(id) ON DELETE CASCADE |
| `direction` | text | no |  |  |
| `sender` | text | no |  |  |
| `type` | text | no | `'text'::text` |  |
| `content` | text | no | `''::text` |  |
| `media_ref` | text | yes |  |  |
| `media_mime` | text | yes |  |  |
| `external_id` | text | yes |  |  |
| `language` | text | yes |  |  |
| `is_followup` | boolean | no | `false` |  |
| `tokens_in` | int | no | `0` |  |
| `tokens_out` | int | no | `0` |  |
| `cost_usd` | numeric | no | `0` |  |
| `trace` | jsonb | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((direction = ANY (ARRAY['in'::text, 'out'::text])))`
- `CHECK ((sender = ANY (ARRAY['customer'::text, 'bot'::text, 'owner'::text, 'system'::text])))`
- `CHECK ((type = ANY (ARRAY['text'::text, 'voice'::text, 'image'::text, 'file'::text, 'contact'::text, 'event'::text])))`

Indexes:

- `INDEX ON messages USING btree (conversation_id, created_at)`
- `UNIQUE INDEX ON messages USING btree (conversation_id, external_id) WHERE (external_id IS NOT NULL)`
- `INDEX ON messages USING btree (project_id, created_at)`

### notification_destinations

Telegram chats that receive the owner's alerts.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; UNIQUE(project_id, chat_id) |
| `chat_id` | text | no |  | UNIQUE(project_id, chat_id) |
| `title` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

### notifications

Alerts to the owner (new lead, booking, handoff...) and whether they were delivered.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `kind` | text | no |  |  |
| `text` | text | no |  |  |
| `delivered` | boolean | no | `false` |  |
| `created_at` | timestamptz | no | `now()` |  |

Indexes:

- `INDEX ON notifications USING btree (project_id, created_at DESC)`

### oauth_clients

MCP connector clients (ChatGPT, Claude) that registered themselves through OAuth dynamic registration: a name, redirect URIs and, for confidential clients, the SHA-256 hash of a secret (#357).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | text | no |  | PK |
| `name` | text | no | `''::text` |  |
| `redirect_uris` | text[] | no |  |  |
| `secret_hash` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

### oauth_codes

One-time OAuth authorization codes (10 minutes, PKCE S256), stored as hashes; issued when an owner approves a connector for one bot.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `code_hash` | text | no |  | PK |
| `client_id` | text | no |  | FK → oauth_clients(id) ON DELETE CASCADE |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `redirect_uri` | text | no |  |  |
| `code_challenge` | text | no |  |  |
| `expires_at` | timestamptz | no |  |  |

Indexes:

- `INDEX ON oauth_codes USING btree (project_id)`

### oauth_tokens

Live OAuth grants of the MCP connector: hashes of the access token (1 hour, opens only /api/mcp) and refresh token (30 days, rotated on use). Deleted when the bot's admin token is rotated.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `client_id` | text | no |  | FK → oauth_clients(id) ON DELETE CASCADE |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `access_hash` | text | no |  | UNIQUE |
| `refresh_hash` | text | no |  | UNIQUE |
| `access_expires_at` | timestamptz | no |  |  |
| `refresh_expires_at` | timestamptz | no |  |  |
| `created_at` | timestamptz | no | `now()` |  |

Indexes:

- `INDEX ON oauth_tokens USING btree (project_id)`

### pending_confirmations

One-time codes confirming write actions requested through the AI-assistant (MCP) connector.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `code` | text | no |  |  |
| `action` | jsonb | no |  |  |
| `expires_at` | timestamptz | no |  |  |
| `used` | boolean | no | `false` |  |
| `created_at` | timestamptz | no | `now()` |  |

### pilot_requests

"Join the pilot" requests from the fake-door pricing section: the plan, the contact the visitor typed and the UTM source. Nobody is charged.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `plan` | text | no |  |  |
| `contact` | text | no |  |  |
| `visitor_id` | text | yes |  |  |
| `utm_source` | text | yes |  |  |
| `utm_medium` | text | yes |  |  |
| `utm_campaign` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |

Checks:

- `CHECK ((plan = ANY (ARRAY['pro'::text, 'business'::text, 'agency'::text])))`
- `CHECK ((visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'::text))`

### price_items

The owner's price list the bot quotes from.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `name` | text | no |  |  |
| `price` | text | no | `''::text` |  |
| `duration_minutes` | int | yes |  |  |
| `description` | text | no | `''::text` |  |
| `category` | text | no | `''::text` |  |
| `sort` | int | no | `0` |  |

Indexes:

- `INDEX ON price_items USING btree (project_id)`

### projects

One business = one bot. Settings, instruction, working hours, booking / follow-up / handoff config, model, quota flags. No user accounts: access is a secret admin token of which only the SHA-256 hash is stored.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `admin_token_hash` | text | no |  | UNIQUE |
| `name` | text | no | `''::text` |  |
| `niche` | text | yes |  |  |
| `description` | text | no | `''::text` |  |
| `ui_language` | text | no | `'en'::text` |  |
| `default_reply_language` | text | no | `'auto'::text` |  |
| `timezone` | text | no | `'Asia/Almaty'::text` |  |
| `model` | text | no | `'gpt-4.1-mini'::text` |  |
| `prompt` | text | no | `''::text` |  |
| `business_info` | jsonb | no | `'{}'::jsonb` |  |
| `tone` | text | no | `'friendly'::text` |  |
| `night_behavior` | text | no | `''::text` |  |
| `working_hours` | jsonb | no | `'{}'::jsonb` |  |
| `booking` | jsonb | no | `'{"enabled": false, "days_ahead": 14, "slot_minutes": 60}'::jsonb` |  |
| `followups` | jsonb | no | `'{"enabled": true, "quiet_end": "09:00", "quiet_start": "21:00", "delays_minutes": [60, 1440, 10080]}'::jsonb` |  |
| `handoff` | jsonb | no | `'{"keywords": [], "on_unknown": true, "on_complaint": true}'::jsonb` |  |
| `status` | text | no | `'active'::text` |  |
| `ai_enabled` | boolean | no | `true` |  |
| `own_api_key_enc` | text | yes |  |  |
| `notify_code` | text | yes |  | UNIQUE |
| `calendar_feed_token` | text | yes |  | UNIQUE |
| `last_activity_at` | timestamptz | no | `now()` |  |
| `inactivity_warned_at` | timestamptz | yes |  |  |
| `created_ip_hash` | text | yes |  |  |
| `created_at` | timestamptz | no | `now()` |  |
| `updated_at` | timestamptz | no | `now()` |  |
| `hide_branding` | boolean | no | `false` |  |

Checks:

- `CHECK ((char_length(prompt) <= 100000))`
- `CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text])))`
- `CHECK ((ui_language = ANY (ARRAY['en'::text, 'kk'::text, 'ru'::text])))`

### rate_limits

Fixed-window rate limit counters shared by all instances.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `key` | text | no |  | PK |
| `window_start` | timestamptz | no |  | PK |
| `count` | int | no | `0` |  |

### schema_migrations

Names of the SQL migrations already applied (forward-only).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `name` | text | no |  | PK |
| `applied_at` | timestamptz | no | `now()` |  |

### unanswered_questions

Questions the bot could not answer from its facts ('what is the bot missing').

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `conversation_id` | uuid | yes |  | FK → conversations(id) ON DELETE CASCADE |
| `question` | text | no |  |  |
| `resolved` | boolean | no | `false` |  |
| `created_at` | timestamptz | no | `now()` |  |

### usage_counters

Per project and local day: AI replies, tokens and cost; drives the daily free quota.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE; PK |
| `day` | date | no |  | PK |
| `ai_replies` | int | no | `0` |  |
| `tokens_in` | bigint | no | `0` |  |
| `tokens_out` | bigint | no | `0` |  |
| `cost_usd` | numeric | no | `0` |  |
| `limit_alert_sent` | boolean | no | `false` |  |

### wa_auth

Encrypted WhatsApp (QR) linked-device credentials and Signal keys, per channel.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `channel_id` | uuid | no |  | FK → channels(id) ON DELETE CASCADE; PK |
| `key` | text | no |  | PK |
| `value` | text | no |  |  |

### webhooks

Outgoing webhooks of the owner's own systems (events, secret for signing).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `project_id` | uuid | no |  | FK → projects(id) ON DELETE CASCADE |
| `url` | text | no |  |  |
| `secret` | text | no |  |  |
| `events` | text[] | no | `'{lead.created,booking.created,handoff.requested}'::text[]` |  |
| `enabled` | boolean | no | `true` |  |
| `created_at` | timestamptz | no | `now()` |  |

