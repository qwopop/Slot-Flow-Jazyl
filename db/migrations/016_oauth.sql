-- OAuth 2.1 for the MCP connector (#357): ChatGPT's connector form only offers "no authentication" or OAuth, so an owner
-- signs in on a SlotFlow consent page instead of pasting the admin token. Every secret is stored as a SHA-256 hash.
-- OAuth access tokens open only /api/mcp; rotating the admin token deletes every grant of the bot.

-- Clients that registered themselves (RFC 7591 dynamic client registration). Public clients have no secret.
CREATE TABLE oauth_clients (
  id text PRIMARY KEY,
  name text NOT NULL DEFAULT '',
  redirect_uris text[] NOT NULL,
  secret_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One-time authorization codes (10 minutes, PKCE S256).
CREATE TABLE oauth_codes (
  code_hash text PRIMARY KEY,
  client_id text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX oauth_codes_project_idx ON oauth_codes (project_id);

-- One row per live grant: the current access token and refresh token (rotated together on refresh).
CREATE TABLE oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  access_hash text NOT NULL UNIQUE,
  refresh_hash text NOT NULL UNIQUE,
  access_expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX oauth_tokens_project_idx ON oauth_tokens (project_id);
