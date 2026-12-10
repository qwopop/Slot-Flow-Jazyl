-- Website chat widget: a "web" channel with a public embed key and look-and-feel settings.
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_type_check;
ALTER TABLE channels ADD CONSTRAINT channels_type_check CHECK (type IN ('telegram','whatsapp','instagram','web','test','demo'));
ALTER TABLE channels ADD COLUMN IF NOT EXISTS public_key text;
ALTER TABLE channels ADD COLUMN IF NOT EXISTS config jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS channels_public_key_idx ON channels(public_key) WHERE public_key IS NOT NULL;
