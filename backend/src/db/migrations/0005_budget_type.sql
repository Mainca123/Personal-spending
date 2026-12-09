ALTER TABLE budgets ADD COLUMN IF NOT EXISTS budget_type VARCHAR(10) NOT NULL DEFAULT 'max' CHECK (budget_type IN ('max', 'min'));
DROP TABLE IF EXISTS savings_entries;
DROP TABLE IF EXISTS savings_targets;
