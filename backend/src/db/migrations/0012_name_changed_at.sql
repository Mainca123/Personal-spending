ALTER TABLE users
  ADD COLUMN IF NOT EXISTS name_changed_at timestamptz;
