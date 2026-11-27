-- Ekip grubu bildirimi mesajı + kullanıcı WhatsApp telefon eşlemesi

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS team_notify_wa_message_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_team_notify_wa_message
  ON tickets(team_notify_wa_message_id)
  WHERE team_notify_wa_message_id IS NOT NULL;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS wa_phone TEXT;

CREATE INDEX IF NOT EXISTS idx_users_wa_phone
  ON users(wa_phone)
  WHERE wa_phone IS NOT NULL;
