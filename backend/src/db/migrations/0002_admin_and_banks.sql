ALTER TABLE users
    ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    ADD COLUMN dashboard_revision BIGINT NOT NULL DEFAULT 0;

-- The existing unique key also permits exactly one unnumbered link per user and bank.
ALTER TABLE user_bank_accounts
    ALTER COLUMN account_number SET DEFAULT '',
    ALTER COLUMN account_holder SET DEFAULT '';

CREATE TABLE password_reset_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    note VARCHAR(300) DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved')),
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_password_reset_status_created ON password_reset_requests(status, created_at DESC);
CREATE UNIQUE INDEX uq_password_reset_pending_user ON password_reset_requests(user_id) WHERE status = 'pending';

-- Advance the cache revision in the writer's transaction, including webhook and cascading writes.
CREATE FUNCTION bump_dashboard_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE users SET dashboard_revision = dashboard_revision + 1 WHERE id = OLD.user_id;
    ELSE
        UPDATE users SET dashboard_revision = dashboard_revision + 1 WHERE id = NEW.user_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER transactions_dashboard_revision AFTER INSERT OR UPDATE OR DELETE ON transactions
    FOR EACH ROW EXECUTE FUNCTION bump_dashboard_revision();
CREATE TRIGGER budgets_dashboard_revision AFTER INSERT OR UPDATE OR DELETE ON budgets
    FOR EACH ROW EXECUTE FUNCTION bump_dashboard_revision();
CREATE TRIGGER categories_dashboard_revision AFTER INSERT OR UPDATE OR DELETE ON categories
    FOR EACH ROW EXECUTE FUNCTION bump_dashboard_revision();
