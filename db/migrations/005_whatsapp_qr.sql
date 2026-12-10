-- WhatsApp through a linked device (QR code, like WhatsApp Web) for personal numbers.
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_type_check;
ALTER TABLE channels ADD CONSTRAINT channels_type_check CHECK (type IN ('telegram','whatsapp','whatsapp_qr','instagram','messenger','web','email','test','demo'));

-- Encrypted session keys of a linked WhatsApp device (credentials and Signal keys). Whoever holds them can act as the account.
CREATE TABLE IF NOT EXISTS wa_auth (
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  key text NOT NULL,
  value text NOT NULL,
  PRIMARY KEY (channel_id, key)
);
