ALTER TABLE budgets ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN NOT NULL DEFAULT TRUE;

-- A populated month stays initialized even after its last budget is deleted.
CREATE TABLE IF NOT EXISTS budget_months (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month CHAR(7) NOT NULL,
    PRIMARY KEY (user_id, month)
);
INSERT INTO budget_months (user_id, month)
SELECT DISTINCT user_id, month FROM budgets
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION remember_budget_month() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO budget_months (user_id, month) VALUES (NEW.user_id, NEW.month)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER budgets_remember_month BEFORE INSERT ON budgets
    FOR EACH ROW EXECUTE FUNCTION remember_budget_month();

CREATE TABLE IF NOT EXISTS savings_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month CHAR(7) NOT NULL,
    min_amount BIGINT NOT NULL CHECK (min_amount > 0),
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, month)
);

CREATE TABLE IF NOT EXISTS savings_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month CHAR(7) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    note VARCHAR(300) NOT NULL DEFAULT '',
    saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_savings_entries_user_month ON savings_entries(user_id, month, saved_at DESC);

CREATE OR REPLACE TRIGGER savings_targets_dashboard_revision AFTER INSERT OR UPDATE OR DELETE ON savings_targets
    FOR EACH ROW EXECUTE FUNCTION bump_dashboard_revision();
CREATE OR REPLACE TRIGGER savings_entries_dashboard_revision AFTER INSERT OR UPDATE OR DELETE ON savings_entries
    FOR EACH ROW EXECUTE FUNCTION bump_dashboard_revision();
