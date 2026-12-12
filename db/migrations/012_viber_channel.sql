-- Viber channel: allow the new channel type (one Viber bot per project, token stored encrypted in channels.credentials_enc).
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_type_check;
ALTER TABLE channels ADD CONSTRAINT channels_type_check CHECK (type IN ('telegram','whatsapp','whatsapp_qr','instagram','messenger','viber','web','email','test','demo'));
