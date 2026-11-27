-- Lokasyon ve manuel kayıt desteği

DO $$ BEGIN
  CREATE TYPE ticket_location AS ENUM ('AS', 'CR', 'KONFERANS', 'LAB', 'DIGER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE ticket_source AS ENUM ('whatsapp', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS location ticket_location NOT NULL DEFAULT 'DIGER';

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS source_type ticket_source NOT NULL DEFAULT 'whatsapp';

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS work_done TEXT;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS created_by_id UUID REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE tickets
  ALTER COLUMN source_group_id DROP NOT NULL;

-- PostgreSQL UNIQUE birden fazla NULL değere izin verir (manuel kayıtlar)
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_wa_message_id_key;
ALTER TABLE tickets ALTER COLUMN wa_message_id DROP NOT NULL;
ALTER TABLE tickets ADD CONSTRAINT tickets_wa_message_id_key UNIQUE (wa_message_id);

CREATE INDEX IF NOT EXISTS idx_tickets_location ON tickets(location);
CREATE INDEX IF NOT EXISTS idx_tickets_source_type ON tickets(source_type);
