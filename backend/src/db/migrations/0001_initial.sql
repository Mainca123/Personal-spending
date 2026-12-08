CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    full_name       VARCHAR(120) NOT NULL,
    timezone        VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash      CHAR(64) NOT NULL UNIQUE, -- SHA-256 hex
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE vietnam_banks (
    code                VARCHAR(20) PRIMARY KEY,     -- vd: 'ICB', 'VCB', 'MB', 'BIDV', 'TCB'
    bin                 VARCHAR(10) NOT NULL UNIQUE, -- vd: '970415' (VietinBank)
    short_name          VARCHAR(50) NOT NULL,        -- vd: 'VietinBank'
    full_name           VARCHAR(150) NOT NULL,
    app_id              VARCHAR(30) NOT NULL,        -- VietQR appId: 'icb', 'vcb', 'mb', 'bidv'...
    logo_url            TEXT,
    requires_sevqr      BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE cho VietinBank cá nhân/HKD
    supports_sepay_out  BOOLEAN NOT NULL DEFAULT FALSE,
    is_popular          BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order          SMALLINT NOT NULL DEFAULT 100
);

CREATE TABLE user_bank_accounts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bank_code           VARCHAR(20) NOT NULL REFERENCES vietnam_banks(code),
    account_number      VARCHAR(40) NOT NULL,
    account_holder      VARCHAR(120) NOT NULL,
    nickname            VARCHAR(80),                 -- vd: "VietinBank chi tiêu chính"
    is_default          BOOLEAN NOT NULL DEFAULT FALSE,
    sepay_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
    sepay_prefix        VARCHAR(20) DEFAULT 'SEVQR', -- Tiền tố ghép cho QR tĩnh nếu bật SePay
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, bank_code, account_number)
);
CREATE INDEX idx_user_banks_user ON user_bank_accounts(user_id);

CREATE TABLE categories (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            VARCHAR(60) NOT NULL,
    icon            VARCHAR(40) NOT NULL DEFAULT 'tag',   -- Lucide icon name
    color           VARCHAR(20) NOT NULL DEFAULT '#3B82F6',
    is_default      BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order      SMALLINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, name)
);
CREATE INDEX idx_categories_user ON categories(user_id, sort_order);

CREATE TABLE budgets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month           CHAR(7) NOT NULL, -- Định dạng 'YYYY-MM'
    category_id     UUID REFERENCES categories(id) ON DELETE CASCADE, -- NULL = Ngân sách chung cả tháng
    amount_limit    BIGINT NOT NULL CHECK (amount_limit > 0),
    warn_threshold  SMALLINT NOT NULL DEFAULT 80 CHECK (warn_threshold BETWEEN 1 AND 100),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Đảm bảo mỗi user chỉ có 1 ngân sách chung/tháng và 1 ngân sách/danh mục/tháng
CREATE UNIQUE INDEX uq_budgets_monthly_total
    ON budgets(user_id, month) WHERE category_id IS NULL;
CREATE UNIQUE INDEX uq_budgets_monthly_category
    ON budgets(user_id, month, category_id) WHERE category_id IS NOT NULL;
CREATE INDEX idx_budgets_user_month ON budgets(user_id, month);

CREATE TABLE transactions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id         UUID REFERENCES categories(id) ON DELETE SET NULL,
    bank_account_id     UUID REFERENCES user_bank_accounts(id) ON DELETE SET NULL,
    direction           VARCHAR(10) NOT NULL DEFAULT 'out' CHECK (direction IN ('out', 'in')),
    amount              BIGINT NOT NULL CHECK (amount >= 0), -- Có thể = 0 khi QR tĩnh chưa nhập số tiền lúc pending
    description         VARCHAR(500) NOT NULL DEFAULT '',
    recipient_bank_bin  VARCHAR(10),
    recipient_account   VARCHAR(40),
    recipient_name      VARCHAR(120),
    source              VARCHAR(20) NOT NULL CHECK (source IN ('manual', 'qr_static', 'qr_dynamic', 'sepay_webhook')),
    status              VARCHAR(20) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
    tracking_code       VARCHAR(40) UNIQUE,          -- vd: 'SEVQR CT8A2F' (chỉ sinh khi QR tĩnh + bật SePay)
    sepay_tx_id         BIGINT UNIQUE,               -- Idempotency chống trùng webhook SePay
    sepay_reference     VARCHAR(80),
    transaction_date    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Composite indexes tối ưu dashboard, lọc tháng, đối soát webhook
CREATE INDEX idx_tx_user_date ON transactions(user_id, transaction_date DESC);
CREATE INDEX idx_tx_user_status_date ON transactions(user_id, status, transaction_date DESC);
CREATE INDEX idx_tx_user_cat_date ON transactions(user_id, category_id, transaction_date DESC);
CREATE INDEX idx_tx_pending_tracking ON transactions(tracking_code) WHERE status = 'pending';

CREATE TABLE goals (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id       UUID REFERENCES goals(id) ON DELETE SET NULL,
    scope           VARCHAR(15) NOT NULL CHECK (scope IN ('long_term', 'monthly', 'daily')),
    period_key      VARCHAR(10), -- NULL cho long_term; 'YYYY-MM' cho monthly; 'YYYY-MM-DD' cho daily
    title           VARCHAR(200) NOT NULL,
    note            VARCHAR(500),
    is_completed    BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at    TIMESTAMPTZ,
    priority        SMALLINT NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3), -- 1: Cao, 2: Trung bình, 3: Thấp
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_goals_user_scope_period ON goals(user_id, scope, period_key);

CREATE TABLE daily_reflections (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    log_date            DATE NOT NULL, -- Theo múi giờ user 'YYYY-MM-DD'
    type                VARCHAR(10) NOT NULL CHECK (type IN ('good', 'bad')),
    content             VARCHAR(300) NOT NULL,
    improvement_plan    VARCHAR(300),  -- Tùy chọn cho type = 'bad' ("Cách cải thiện lần sau")
    points_awarded      SMALLINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reflections_user_date_type ON daily_reflections(user_id, log_date DESC, type);

CREATE TABLE user_reflection_stats (
    user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total_points        INT NOT NULL DEFAULT 0,
    current_streak      INT NOT NULL DEFAULT 0,
    longest_streak      INT NOT NULL DEFAULT 0,
    last_qualified_date DATE,          -- Ngày gần nhất đạt >= 1 việc tốt
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
