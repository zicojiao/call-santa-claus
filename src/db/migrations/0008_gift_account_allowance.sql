-- 新礼物各消耗一份。历史礼物只扣一次免费名额，以及原规则下实际超出免费上限的份数。
ALTER TABLE gift ADD COLUMN allowance_cost INTEGER NOT NULL DEFAULT 1;
WITH daily AS (
  SELECT id, user_id, season, created_at,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at, id) AS account_rank,
    ROW_NUMBER() OVER (PARTITION BY user_id, season, created_day ORDER BY created_at, id) AS day_rank
  FROM gift
), ranked AS (
  SELECT id, account_rank, day_rank, SUM(CASE WHEN day_rank <= 3 THEN 1 ELSE 0 END)
    OVER (PARTITION BY user_id, season ORDER BY created_at, id) AS base_used
  FROM daily
)
UPDATE gift SET allowance_cost = 0 WHERE id IN (
  SELECT id FROM ranked WHERE account_rank > 1 AND day_rank <= 3 AND base_used <= 5
);
