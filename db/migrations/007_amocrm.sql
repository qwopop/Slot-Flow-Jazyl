-- amoCRM: each lead becomes a contact + deal in the owner's amoCRM account (long-lived token of a private integration).
CREATE TABLE IF NOT EXISTS amocrm (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  base_url text NOT NULL,          -- https://<account>.amocrm.ru (or .amocrm.com / .kommo.com)
  token_enc text NOT NULL,         -- encrypted long-lived token
  account_name text,
  pipeline_id bigint,
  status_map jsonb NOT NULL DEFAULT '{}'::jsonb,   -- SlotFlow status -> amoCRM stage id
  last_error text,
  last_sync_at timestamptz,
  synced_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Which amoCRM deal / contact belongs to which lead (so changes update the same deal instead of creating a new one).
CREATE TABLE IF NOT EXISTS amocrm_links (
  lead_id uuid PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  account text NOT NULL,           -- base_url the ids belong to
  amo_lead_id bigint NOT NULL,
  amo_contact_id bigint,
  contact_sig text,                -- name|phone last written to the contact: the contact is only rewritten when this changes
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS amocrm_links_project_idx ON amocrm_links (project_id);
