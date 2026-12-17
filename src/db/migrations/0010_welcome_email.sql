-- 一个已验证的账号只排入一次，删除账号时一并清除投递记录。
CREATE TABLE welcome_email (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  locale TEXT NOT NULL,
  next_attempt INTEGER,
  first_attempt INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER,
  last_status INTEGER
);
CREATE INDEX welcome_email_due ON welcome_email(next_attempt) WHERE next_attempt IS NOT NULL;
