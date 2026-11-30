-- Görevi tamamlayan personel
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS completed_by_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_completed_by ON tasks(completed_by_id);
