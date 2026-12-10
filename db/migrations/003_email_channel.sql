-- Email channel: a mailbox read over IMAP and answered over SMTP.
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_type_check;
ALTER TABLE channels ADD CONSTRAINT channels_type_check CHECK (type IN ('telegram','whatsapp','instagram','web','email','test','demo'));
-- Channel-specific conversation state (for email: subject and message ids, so replies thread correctly).
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}'::jsonb;
