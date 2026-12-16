-- Agency white-label (#216): bots created from a pilot agency link show no SlotFlow branding on the dashboard and widget.
-- Set by the team (pilot code at creation, or by hand), never by a public request.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS hide_branding boolean NOT NULL DEFAULT false;
