-- Bitrix24: each lead becomes a CRM lead (classic CRM) or a contact + deal (simple CRM) through an inbound webhook.
CREATE TABLE IF NOT EXISTS bitrix24 (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  webhook_enc text NOT NULL,       -- encrypted inbound webhook address (it contains the secret code)
  host text NOT NULL,              -- mycompany.bitrix24.ru (shown in the dashboard)
  entity text NOT NULL DEFAULT 'lead' CHECK (entity IN ('lead', 'deal')),
  pipeline_id text,                -- deal category id ('0' = general); empty for leads
  status_map jsonb NOT NULL DEFAULT '{}'::jsonb,   -- SlotFlow status -> Bitrix24 status / stage id
  last_error text,
  last_sync_at timestamptz,
  synced_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bitrix24_links (
  lead_id uuid PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  account text NOT NULL,           -- host the ids belong to
  entity text NOT NULL,
  remote_id bigint NOT NULL,       -- Bitrix24 lead or deal id
  contact_id bigint,               -- Bitrix24 contact id (deal mode)
  contact_sig text,                -- name|phone last written: contact data is only rewritten when this changes
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bitrix24_links_project_idx ON bitrix24_links (project_id);
