CREATE TABLE call_receipt (
  id TEXT PRIMARY KEY,
  gift_id TEXT REFERENCES gift(id),
  started_at INTEGER NOT NULL,
  connected_at INTEGER,
  ended_at INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  end_reason TEXT NOT NULL,
  first_audio INTEGER NOT NULL,
  exchanged INTEGER NOT NULL,
  qa INTEGER NOT NULL
);
CREATE INDEX call_receipt_gift ON call_receipt (gift_id, started_at) WHERE gift_id IS NOT NULL;
