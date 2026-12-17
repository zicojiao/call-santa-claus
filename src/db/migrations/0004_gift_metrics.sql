-- Gift referral records.
-- source_gift_id: the gift whose "send one too" link the sender came from (server-validated, never
-- shown to anyone); used for the share coefficient K. qa: created by known test traffic.
ALTER TABLE gift ADD COLUMN source_gift_id TEXT;
ALTER TABLE gift ADD COLUMN qa INTEGER;
CREATE INDEX gift_source ON gift (source_gift_id) WHERE source_gift_id IS NOT NULL;
CREATE INDEX gift_created_day ON gift (created_day);
