-- Son WhatsApp durum geçişinin nedeni (kopma teşhisi)
ALTER TABLE whatsapp_settings
  ADD COLUMN IF NOT EXISTS last_status_reason TEXT;
