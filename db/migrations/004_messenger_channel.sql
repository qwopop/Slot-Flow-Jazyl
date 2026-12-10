-- Facebook Messenger channel (Instagram and WhatsApp already exist in the list).
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_type_check;
ALTER TABLE channels ADD CONSTRAINT channels_type_check CHECK (type IN ('telegram','whatsapp','instagram','messenger','web','email','test','demo'));
