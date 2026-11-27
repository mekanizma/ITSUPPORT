-- WhatsApp kullanıcı adı (@username) ile 👍 atama eşlemesi

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS wa_username TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_wa_username_unique
  ON users (lower(wa_username))
  WHERE wa_username IS NOT NULL AND btrim(wa_username) <> '';
