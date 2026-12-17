-- 每次人工审核使用平台及帖子编号去重，额度归属于获批账号及当季。
CREATE TABLE gift_review_grant (
  post_key TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  season INTEGER NOT NULL,
  approved_day INTEGER NOT NULL,
  extra_links INTEGER NOT NULL CHECK (typeof(extra_links) = 'integer' AND extra_links > 0)
);
CREATE INDEX gift_review_grant_sender ON gift_review_grant(user_id, season);
