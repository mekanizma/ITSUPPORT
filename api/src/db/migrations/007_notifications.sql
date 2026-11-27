-- E-posta / WhatsApp hatırlatma izleme alanları

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS last_staff_action_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stale_reminder_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS team_notify_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS team_remind_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tickets_stale_open
  ON tickets (status, last_staff_action_at, opened_at)
  WHERE status <> 'cozuldu';

CREATE INDEX IF NOT EXISTS idx_tickets_team_remind
  ON tickets (team_notify_at)
  WHERE team_notify_wa_message_id IS NOT NULL
    AND assignee_id IS NULL
    AND team_remind_sent_at IS NULL;
