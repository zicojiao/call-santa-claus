-- 每份礼物只有一次实际听到圣诞老人的实时通话。
ALTER TABLE gift ADD COLUMN live_completed INTEGER NOT NULL DEFAULT 0;

UPDATE gift SET live_completed = 1 WHERE EXISTS (
  SELECT 1 FROM call_receipt WHERE gift_id = gift.id AND (first_audio = 1 OR exchanged = 1)
) OR (called_at IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM call_receipt WHERE gift_id = gift.id AND started_at <= gift.called_at
));

-- 和通话回执在同一事务中生效；失败或未听到声音的连接可以重试。
CREATE TRIGGER gift_live_completed_after_receipt AFTER INSERT ON call_receipt
WHEN NEW.gift_id IS NOT NULL AND (NEW.first_audio = 1 OR NEW.exchanged = 1)
BEGIN
  UPDATE gift SET live_completed = 1 WHERE id = NEW.gift_id;
END;
