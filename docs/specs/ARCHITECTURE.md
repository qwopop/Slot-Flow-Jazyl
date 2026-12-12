# Architecture

Version: 1.0.0

Written from the code (see file paths). Where something is not measured or not built, it says so.
Table-level detail lives in [`DATA_MODEL.md`](DATA_MODEL.md); every HTTP route is in [`openapi.yaml`](openapi.yaml).

## 1. Components

```mermaid
flowchart LR
  subgraph Customers
    TG[Telegram]; WA[WhatsApp Cloud / QR]; IG[Instagram / Messenger]; VB[Viber]; EM[Email IMAP/SMTP]; WEB[Website widget]
  end
  subgraph Web["Web process (Next.js 16)"]
    HOOK[Webhooks and /api/widget]
    ADMIN[Dashboard + /api/admin + /api/v1]
  end
  subgraph Worker["Worker process"]
    LOOP[tick loop: jobs, polling, followups, maintenance]
  end
  DB[(PostgreSQL 16 + pgvector\nstate + job queue)]
  LLM[LLM providers\nOpenAI / Gemini / OpenRouter / Groq]
  EXT[Sheets / amoCRM / Bitrix24]
  TG & WA & IG & VB & WEB --> HOOK
  HOOK --> DB
  ADMIN <--> DB
  LOOP <--> DB
  EM <--> LOOP
  TG <--> LOOP
  LOOP --> LLM
  LOOP --> EXT
  LOOP --> TG & WA & IG & VB & EM
```

| Component | Where | Role |
|---|---|---|
| Web app | `src/app/`, `src/components/` | landing, dashboard, webhooks, widget API, owner REST |
| Worker | `src/worker/index.ts`, `run.ts` | runs jobs, polls Telegram/email/WhatsApp-QR, follow-ups, maintenance |
| Database | `db/migrations/` | all state **and** the job queue (no Redis, no broker) |
| Engine | `src/server/engine/` | message pipeline, reply generation, booking, interview, analytics |
| Channels | `src/server/channels/` | one adapter per messenger behind a common send/download interface |
| LLM layer | `src/server/llm/` | providers, model chain, automatic fallback |
| Integrations | `src/server/integrations/` | Google Sheets, amoCRM, Bitrix24 |
| Admin API | `src/server/admin-api.ts` | route table for the dashboard and the public `/api/v1` allow-list (`v1-routes.ts`) |

The web and worker processes share only the database. Either can be restarted without losing work.

## 2. Message flow (customer message to reply)

1. **Ingest** (`engine/pipeline.ts`): a channel delivers a message (webhook, widget POST, or a worker poll). The message is stored, deduplicated, attached to a customer and conversation, then a `reply` job is enqueued (debounced, so several quick messages become one answer).
2. **Claim**: the worker takes the job with `FOR UPDATE SKIP LOCKED`.
3. **Generate** (`engine/reply.ts`, `generateAndSend`):
   - take the conversation lock (`reply_lock_until`, 3 minutes);
   - read the customer messages newer than `last_answered_in_at`;
   - decide whether to answer at all (`blockReason`: bot paused, handed to a human, quota, kill switch);
   - reserve one reply from the plan quota (`usage_counters`, atomic upsert; refunded if generation fails);
   - transcribe/describe media;
   - build context: rules, instruction, facts, working hours, prices, FAQ, top-5 knowledge chunks (pgvector);
   - run the LLM tool loop, at most `MAX_TOOL_ROUNDS = 5` tool rounds (`engine/tools.ts`: booking, lead capture, handoff, ...).
4. **Send**: optional human-like pacing and typing indicator, then the channel adapter sends the text.
5. **Record**: store the reply with its trace, token counts and cost; schedule follow-ups; call `leadChanged` so integrations sync.

## 3. Job queue (`src/server/queue.ts`)

Postgres table, no external broker.

- Job types: `reply`, `followup.scan`, `index_document`, `notify`, `webhook.deliver`, `maintenance.inactive`, `wa_qr.send`, `sheets.sync`, `amo.sync`, `bitrix.sync`.
- Claiming: `FOR UPDATE SKIP LOCKED`, so several workers never take the same job.
- Idempotency: `idempotency_key` makes a duplicate enqueue a no-op.
- Retries: exponential backoff `min(600, 5 * 2^(attempts-1))` seconds, `max_attempts` default 5, then the job is marked failed.
- Crash recovery: jobs stuck in `running` for more than 5 minutes are put back (`recoverStuckJobs`).
- The worker tick runs up to 8 jobs concurrently.

## 4. LLM layer (`src/server/llm/`)

- Providers: OpenAI, Gemini, OpenRouter, Groq (`openai.ts` speaks the OpenAI-compatible API; `models.ts` lists models and which are free).
- `chatWithFallback` walks a model chain (`modelChain`): the project's chosen model first, then the configured fallbacks. A failing model goes on a cooldown and is skipped for a while.
- A project can bring its own key (`projects.own_api_key_enc`, encrypted); the picker only offers models that have a key (`offeredModels`).
- `LLM_PROVIDER=mock` is used in tests and needs no network.

## 5. Channels and integrations

Adapters implement the same small interface (`channels/types.ts`): send text, send typing, download media.

| Channel | How messages arrive | Notes |
|---|---|---|
| Telegram | worker long-polling or webhook | token encrypted |
| WhatsApp Cloud API | webhook | signature-checked |
| WhatsApp QR | Baileys socket kept by the worker | auth state in `wa_auth`, encrypted |
| Instagram / Messenger | Meta webhook | signature-checked, token + app secret encrypted |
| Viber | Viber Bot webhook (`/api/viber/<channel>`) | `X-Viber-Content-Signature` HMAC-checked, bot token encrypted |
| Email | worker polls IMAP, replies via SMTP | mailbox credentials encrypted |
| Website widget | `/api/widget/*` | public key per channel, CAPTCHA and rate limit |

Every call to a third-party API (amoCRM, Bitrix24, Google Sheets, Meta Graph, Telegram) goes through `src/server/resilience.ts`: a fresh timeout per attempt, up to 2 retries with exponential backoff and full jitter (honouring `Retry-After`), and a per-host circuit breaker (opens after 5 consecutive failures, probes again after 30 s). Only failure paths change: a call that succeeds first time is untouched. A call that is not safe to repeat (sending a message) is retried only when the provider says it did not process it (429, 503), never after a timeout or a 500. Webhooks are signature-checked on the way in.

Integrations (Sheets, amoCRM, Bitrix24) share one pattern: a table, a module, a job type, admin routes, and a `leadChanged(projectId, leadId)` hook that enqueues a sync. They are tested against injected fake HTTP clients, not live services.

## 6. Security model

- **Tenancy**: every row has `project_id`; the owner is identified by an admin token and only its SHA-256 hash is stored.
- **Secrets at rest**: AES-256-GCM (`crypto.ts`), key from `ENCRYPTION_KEY`, which must never change once data exists.  This includes the Google Sheets script URL and secret; rows saved before encryption was added are encrypted on first use.
- **Outbound fetches** of user-supplied URLs go through `safe-fetch.ts` (blocks private/internal addresses).
- **Abuse control**: Postgres fixed-window rate limiter (`ratelimit.ts`), proof-of-work or Turnstile CAPTCHA on public forms (`captcha.ts`), IPs stored hashed, a kill switch that stops all replies.
- **Headers/routing**: security headers in `next.config.ts`, locale routing in `proxy.ts`.
- **Pipeline checks** (CI): gitleaks, CodeQL, Trivy, `npm audit` (see `docs/infra/SECURITY_SCANNING.md`).

## 7. Failure modes

| Failure | What happens |
|---|---|
| Worker crashes mid-job | job is recovered after 5 min and retried |
| LLM provider down or rate-limited | next model in the chain; if all fail the job retries with backoff and the reserved quota is refunded |
| Two messages at once | debounce plus conversation lock, so one answer covers both |
| Duplicate webhook | message dedupe plus job idempotency key |
| Integration (CRM/Sheets) down | calls are retried briefly, then the breaker fails fast for 30 s; the sync job retries later; replies to customers are not affected |
| Database down | web and worker both stop serving; nothing is buffered elsewhere |
| Two customers book the same slot at the same instant | one wins, the other gets `slot_not_available` (per-project advisory lock in `createBooking`) |

## 8. Scaling limits

Not measured yet. Load tests are tracked in `docs/load-testing/`. What the code implies:

- Database pool: `DB_POOL_MAX`, default 10 connections per process.
- Worker concurrency: 8 jobs per tick per worker; more workers can be added because claiming is lock-safe.
- The job queue, rate limiter and message store all share one Postgres, which is the first expected bottleneck.
- Knowledge search is a pgvector query per reply; index size limits are untested.

## 9. Deployment

Not deployed yet. `npm run dev:all` starts web (:3000) and worker. Production needs a Postgres with `pgvector`, `ENCRYPTION_KEY`, and at least one LLM key (see `.env.example`).
