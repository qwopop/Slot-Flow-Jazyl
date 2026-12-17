-- Durable replay protection for owner message sends (#292).
-- Completed responses are retained for seven days. Pending records are retained until
-- delivery is resolved because a provider may have accepted a send before a network/DB failure.
CREATE TABLE owner_message_idempotency (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 128),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  response_body jsonb,
  message_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  expires_at timestamptz,
  UNIQUE (project_id, conversation_id, idempotency_key),
  CHECK (
    (status = 'pending' AND response_body IS NULL AND completed_at IS NULL)
    OR
    (status = 'completed' AND response_body IS NOT NULL AND completed_at IS NOT NULL AND expires_at IS NOT NULL)
  )
);

CREATE INDEX owner_message_idempotency_expiry_idx
  ON owner_message_idempotency (expires_at)
  WHERE status = 'completed';
