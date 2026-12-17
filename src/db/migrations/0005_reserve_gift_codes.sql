-- Gift rows cascade on account deletion. Keep only the public code, with no link back
-- to an account or gift, so a previously shared URL can never resolve to a new gift.
CREATE TABLE gift_code_reservation (
  code TEXT PRIMARY KEY NOT NULL
) WITHOUT ROWID;

INSERT INTO gift_code_reservation (code)
SELECT short_id FROM gift WHERE short_id IS NOT NULL;

CREATE TRIGGER gift_reserve_code
AFTER INSERT ON gift
WHEN NEW.short_id IS NOT NULL
BEGIN
  INSERT INTO gift_code_reservation (code) VALUES (NEW.short_id);
END;
