-- 凭证用于限时查看截图，与客户端请求编号分开存储。
CREATE TABLE gift_review_submission (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  post_url TEXT NOT NULL,
  screenshot BLOB,
  created_at INTEGER NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, request_id)
);
CREATE INDEX gift_review_submission_time ON gift_review_submission(user_id, created_at);
