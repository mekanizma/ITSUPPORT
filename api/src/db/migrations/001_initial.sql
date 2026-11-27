-- IT Destek Sistemi - İlk şema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE user_role AS ENUM ('admin', 'technician');
CREATE TYPE ticket_status AS ENUM (
  'yeni',
  'islemde',
  'beklemede',
  'cozuldu',
  'sorun_devam'
);
CREATE TYPE attachment_status AS ENUM ('hazir', 'indirilemedi', 'yok');
CREATE TYPE wa_connection_status AS ENUM (
  'bagli_degil',
  'qr_bekleniyor',
  'baglaniyor',
  'baglandi',
  'baglanti_koptu'
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'technician',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE whatsapp_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  connection_status wa_connection_status NOT NULL DEFAULT 'bagli_degil',
  connected_phone TEXT,
  source_group_id TEXT,
  source_group_name TEXT,
  team_group_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  team_group_id TEXT,
  team_group_name TEXT,
  last_disconnect_at TIMESTAMPTZ,
  last_connected_at TIMESTAMPTZ,
  catchup_unverified BOOLEAN NOT NULL DEFAULT FALSE,
  last_notification_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO whatsapp_settings (id) VALUES (1);

CREATE TABLE ticket_counters (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_number INTEGER NOT NULL DEFAULT 0
);

INSERT INTO ticket_counters (id, last_number) VALUES (1, 0);

CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  summary TEXT NOT NULL,
  original_text TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_wa_id TEXT,
  source_group_id TEXT NOT NULL,
  source_group_name TEXT,
  wa_message_id TEXT NOT NULL UNIQUE,
  status ticket_status NOT NULL DEFAULT 'yeni',
  assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  attachment_status attachment_status NOT NULL DEFAULT 'yok',
  attachment_filename TEXT,
  attachment_mime TEXT,
  attachment_path TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tickets_status ON tickets(status);
CREATE INDEX idx_tickets_assignee ON tickets(assignee_id);
CREATE INDEX idx_tickets_opened_at ON tickets(opened_at DESC);
CREATE INDEX idx_tickets_wa_message_id ON tickets(wa_message_id);

CREATE TABLE ticket_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  from_status ticket_status,
  to_status ticket_status,
  note TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ticket_events_ticket ON ticket_events(ticket_id, created_at DESC);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
