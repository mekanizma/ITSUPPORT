-- Oda / salon kodu (ör. AS 120, CR120)
ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS location_detail TEXT;
