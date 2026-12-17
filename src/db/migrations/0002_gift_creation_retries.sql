ALTER TABLE gift ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX gift_sender_request ON gift (user_id, request_id);
