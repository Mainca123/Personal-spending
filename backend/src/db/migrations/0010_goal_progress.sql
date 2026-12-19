ALTER TABLE goals
  ADD COLUMN completion_percent smallint NOT NULL DEFAULT 0,
  ADD COLUMN incomplete_reason varchar(500);
UPDATE goals SET completion_percent = 100 WHERE is_completed;
ALTER TABLE goals ADD CONSTRAINT goals_progress_check CHECK (
  completion_percent BETWEEN 0 AND 100
  AND is_completed = (completion_percent = 100)
  AND (completion_percent = 0 OR incomplete_reason IS NOT NULL OR is_completed)
  AND (NOT is_completed OR incomplete_reason IS NULL)
);
