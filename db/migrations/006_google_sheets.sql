-- Google Sheets: leads are sent to an Apps Script web app that the owner deploys from their own spreadsheet.
CREATE TABLE IF NOT EXISTS google_sheets (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  secret text NOT NULL,            -- shared with the owner's script; the script rejects calls without it
  url text,                        -- the deployed web app address (NULL until the owner connects it)
  last_error text,
  last_sync_at timestamptz,
  synced_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
