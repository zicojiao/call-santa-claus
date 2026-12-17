-- Short gift links (2026-12-05): /gift/<short_id>. The link no longer carries the gift, so the
-- content (child's first name, sender, relation, topic, the one-line detail, occasion, language)
-- is stored here. It is erased when the link expires (daily cron and on read) or when the sender
-- deletes the gift. The row stays without content so the sender's season limit still counts it.
ALTER TABLE gift ADD COLUMN short_id TEXT;
ALTER TABLE gift ADD COLUMN content TEXT;
ALTER TABLE gift ADD COLUMN deleted_at INTEGER;
CREATE UNIQUE INDEX gift_short_id ON gift (short_id);
CREATE INDEX gift_content_expiry ON gift (expires_day) WHERE content IS NOT NULL;
