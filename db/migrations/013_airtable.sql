-- Airtable: each lead becomes a record in the owner's own table through a personal access token.
CREATE TABLE IF NOT EXISTS airtable (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  token_enc text NOT NULL,         -- encrypted personal access token
  base_id text NOT NULL,           -- appXXXXXXXXXXXXXX
  table_name text NOT NULL,        -- table name or id (tblXXXXXXXXXXXXXX)
  last_error text,
  last_sync_at timestamptz,
  synced_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS airtable_links (
  lead_id uuid PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  base_id text NOT NULL,           -- the record id belongs to this base
  record_id text NOT NULL,         -- recXXXXXXXXXXXXXX
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS airtable_links_project_idx ON airtable_links (project_id);
