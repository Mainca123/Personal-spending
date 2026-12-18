-- Build before locking the expense tables. Branch reads and ON DELETE SET
-- NULL need to find direct children.
CREATE INDEX idx_goals_parent_user ON goals(parent_id, user_id) WHERE parent_id IS NOT NULL;

-- Monthly caches are invalidated by the application. No read path uses
-- dashboard_revision. Keep the column and function for older schema tooling.
DROP TRIGGER IF EXISTS transactions_dashboard_revision ON transactions;
DROP TRIGGER IF EXISTS budgets_dashboard_revision ON budgets;
DROP TRIGGER IF EXISTS categories_dashboard_revision ON categories;
