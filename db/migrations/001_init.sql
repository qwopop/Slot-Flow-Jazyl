-- SlotFlow initial schema
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- One project = one business = one bot. No user accounts: access is a secret admin token (only its hash is stored).
CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_token_hash text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  niche text,
  description text NOT NULL DEFAULT '',
  ui_language text NOT NULL DEFAULT 'en' CHECK (ui_language IN ('en','kk','ru')),
  default_reply_language text NOT NULL DEFAULT 'auto',
  timezone text NOT NULL DEFAULT 'Asia/Almaty',
  model text NOT NULL DEFAULT 'gpt-4.1-mini',
  prompt text NOT NULL DEFAULT '' CHECK (char_length(prompt) <= 100000),
  business_info jsonb NOT NULL DEFAULT '{}'::jsonb,   -- address, phone, website, hours text, etc.
  tone text NOT NULL DEFAULT 'friendly',
  night_behavior text NOT NULL DEFAULT '',
  working_hours jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"mon":[["09:00","18:00"]],...}
  booking jsonb NOT NULL DEFAULT '{"enabled":false,"slot_minutes":60,"days_ahead":14}'::jsonb,
  followups jsonb NOT NULL DEFAULT '{"enabled":true,"delays_minutes":[60,1440,10080],"quiet_start":"21:00","quiet_end":"09:00"}'::jsonb,
  handoff jsonb NOT NULL DEFAULT '{"keywords":[],"on_unknown":true,"on_complaint":true}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')),
  ai_enabled boolean NOT NULL DEFAULT true,           -- per-project kill switch
  own_api_key_enc text,                                -- owner's own OpenAI key (encrypted, never returned)
  notify_code text UNIQUE,                             -- one-time code to link a Telegram chat
  calendar_feed_token text UNIQUE,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  inactivity_warned_at timestamptz,
  created_ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('telegram','whatsapp','instagram','test','demo')),
  credentials_enc text,
  external_name text,               -- e.g. Telegram bot @username
  external_id text,                 -- e.g. Telegram bot id
  webhook_secret text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','error','disabled')),
  last_error text,
  last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX channels_project_idx ON channels(project_id);
-- one bot token cannot be attached to two projects
CREATE UNIQUE INDEX channels_external_unique ON channels(type, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  channel text NOT NULL,
  external_id text NOT NULL,
  name text,
  username text,
  phone text,
  language text,
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, channel, external_id)
);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES channels(id) ON DELETE SET NULL,
  channel text NOT NULL,
  mode text NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai','human')),
  needs_human boolean NOT NULL DEFAULT false,
  handoff_reason text,
  unread_count int NOT NULL DEFAULT 0,
  has_lead boolean NOT NULL DEFAULT false,
  booked boolean NOT NULL DEFAULT false,
  opted_out boolean NOT NULL DEFAULT false,
  language text,
  summary text,
  is_test boolean NOT NULL DEFAULT false,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_customer_message_at timestamptz,
  last_bot_reply_at timestamptz,
  last_answered_in_at timestamptz,      -- newest customer message already answered
  reply_lock_until timestamptz,         -- per-conversation lock so two workers never answer twice
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, customer_id)
);
CREATE INDEX conversations_project_idx ON conversations(project_id, last_message_at DESC);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  sender text NOT NULL CHECK (sender IN ('customer','bot','owner','system')),
  type text NOT NULL DEFAULT 'text' CHECK (type IN ('text','voice','image','file','contact','event')),
  content text NOT NULL DEFAULT '',
  media_ref text,                 -- e.g. telegram file_id
  media_mime text,
  external_id text,               -- channel message id, used for deduplication
  language text,
  is_followup boolean NOT NULL DEFAULT false,
  tokens_in int NOT NULL DEFAULT 0,
  tokens_out int NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,   -- internal monitoring only, never billed
  trace jsonb,                    -- "why did the bot answer this way"
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conv_idx ON messages(conversation_id, created_at);
CREATE INDEX messages_project_idx ON messages(project_id, created_at);
CREATE UNIQUE INDEX messages_dedup ON messages(conversation_id, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE price_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  price text NOT NULL DEFAULT '',
  duration_minutes int,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  sort int NOT NULL DEFAULT 0
);
CREATE INDEX price_items_project_idx ON price_items(project_id);

CREATE TABLE faq_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  sort int NOT NULL DEFAULT 0
);

CREATE TABLE knowledge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('file','url','text')),
  title text NOT NULL,
  source text,
  raw_text text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','indexing','ready','error')),
  error text,
  chunk_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  idx int NOT NULL,
  content text NOT NULL,
  embedding_model text NOT NULL,
  embedding vector(1536) NOT NULL
);
CREATE INDEX knowledge_chunks_project_idx ON knowledge_chunks(project_id);
CREATE INDEX knowledge_chunks_hnsw ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);

CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  name text,
  phone text,
  request text,
  fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','won','lost')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX leads_project_idx ON leads(project_id, created_at DESC);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  service text,
  customer_name text,
  phone text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
  calendar_event_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_project_idx ON bookings(project_id, starts_at);

CREATE TABLE followup_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  step int NOT NULL,
  hint text,
  run_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','sent','cancelled','skipped')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX followup_jobs_due_idx ON followup_jobs(status, run_at);

-- Generic Postgres-backed job queue (FOR UPDATE SKIP LOCKED)
CREATE TABLE jobs (
  id bigserial PRIMARY KEY,
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  run_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  idempotency_key text,
  last_error text,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_due_idx ON jobs(status, run_at);
CREATE UNIQUE INDEX jobs_idem_pending ON jobs(idempotency_key) WHERE idempotency_key IS NOT NULL AND status = 'pending';

CREATE TABLE usage_counters (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  day date NOT NULL,
  ai_replies int NOT NULL DEFAULT 0,
  tokens_in bigint NOT NULL DEFAULT 0,
  tokens_out bigint NOT NULL DEFAULT 0,
  cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  limit_alert_sent boolean NOT NULL DEFAULT false,
  PRIMARY KEY (project_id, day)
);

CREATE TABLE rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count int NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

CREATE TABLE notification_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chat_id text NOT NULL,
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, chat_id)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind text NOT NULL,
  text text NOT NULL,
  delivered boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_project_idx ON notifications(project_id, created_at DESC);

-- "What is the bot missing?"
CREATE TABLE unanswered_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE CASCADE,
  question text NOT NULL,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE custom_tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (name ~ '^[a-z][a-z0-9_]{1,40}$'),
  description text NOT NULL,
  url text NOT NULL,
  method text NOT NULL DEFAULT 'POST' CHECK (method IN ('GET','POST')),
  secret text,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, name)
);

CREATE TABLE webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  url text NOT NULL,
  secret text NOT NULL,
  events text[] NOT NULL DEFAULT '{lead.created,booking.created,handoff.requested}',
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- confirmations for actions that write to customers via the AI-assistant connector
CREATE TABLE pending_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code text NOT NULL,
  action jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  actor text NOT NULL,          -- owner | connector | system | api
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_project_idx ON audit_log(project_id, created_at DESC);

CREATE TABLE heartbeats (
  name text PRIMARY KEY,
  beat_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
