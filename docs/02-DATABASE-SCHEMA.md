# 02. Thiết kế Cơ sở Dữ liệu (PostgreSQL + Drizzle ORM)

## 1. Sơ đồ quan hệ thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ refresh_tokens : has
    users ||--o{ user_bank_accounts : owns
    vietnam_banks ||--o{ user_bank_accounts : references
    users ||--o{ categories : owns
    users ||--o{ budgets : sets
    categories ||--o{ budgets : "optional (NULL = cả tháng)"
    users ||--o{ transactions : records
    categories ||--o{ transactions : categorizes
    user_bank_accounts ||--o{ transactions : "paid via"
    users ||--o{ goals : tracks
    goals ||--o{ goals : "parent_id (optional)"
    users ||--o{ daily_reflections : logs
    users ||--|| user_reflection_stats : summarizes
```

---

## 2. Chi tiết các bảng, Constraints & Indexes

> **Quy ước chung:**
> - Khóa chính dùng `UUID` (`gen_random_uuid()`) để tránh lộ tổng số bản ghi và chống đoán ID tuần tự.
> - Tiền tệ lưu kiểu `BIGINT` (đơn vị **VNĐ**, số nguyên dương, không bao giờ dùng `FLOAT` tránh sai số làm tròn).
> - Thời gian lưu `TIMESTAMPTZ` (múi giờ UTC trong DB, quy đổi `Asia/Ho_Chi_Minh` khi tính ngày `YYYY-MM-DD` / tháng `YYYY-MM`).

### 2.1. `users` & `refresh_tokens`
```sql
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
```

### 2.2. `vietnam_banks` (Danh mục ngân hàng phổ biến — Seed sẵn)
```sql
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
```

**Seed tối thiểu 16 ngân hàng phổ biến:**
1. `ICB` / `970415` / `VietinBank` (`app_id: 'icb'`, `requires_sevqr: true`, `supports_sepay_out: true`)
2. `VCB` / `970436` / `Vietcombank` (`app_id: 'vcb'`)
3. `BIDV` / `970418` / `BIDV` (`app_id: 'bidv'`)
4. `MB` / `970422` / `MBBank` (`app_id: 'mb'`)
5. `TCB` / `970407` / `Techcombank` (`app_id: 'tcb'`)
6. `ACB` / `970416` / `ACB` (`app_id: 'acb'`)
7. `VPB` / `970432` / `VPBank` (`app_id: 'vpb'`)
8. `TPB` / `970423` / `TPBank` (`app_id: 'tpb'`, `supports_sepay_out: true`)
9. `STB` / `970403` / `Sacombank` (`app_id: 'stb'`, `supports_sepay_out: true`)
10. `MSB` / `970426` / `MSB` (`app_id: 'msb'`)
11. `VIB` / `970441` / `VIB` (`app_id: 'vib'`)
12. `HDB` / `970437` / `HDBank` (`app_id: 'hdb'`)
13. `OCB` / `970448` / `OCB` (`app_id: 'ocb'`)
14. `SHB` / `970443` / `SHB` (`app_id: 'shb'`)
15. `AGRIBANK` / `970405` / `Agribank` (`app_id: 'vba'`)
16. `CAKE` / `546034` / `Cake by VPBank` (`app_id: 'cake'`)

### 2.3. `user_bank_accounts` (Ngân hàng người dùng đã nối vào hệ thống)
```sql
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
```

### 2.4. `categories` (Danh mục chi tiêu)
```sql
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
```
> Khi user mới đăng ký, tự động tạo 8 danh mục mặc định: *Ăn uống, Di chuyển, Mua sắm, Hóa đơn & Nhà cửa, Sức khỏe, Học tập, Giải trí, Khác*.

### 2.5. `budgets` (Ngân sách chung tháng & theo từng danh mục)
```sql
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
```

### 2.6. `transactions` (Khoản chi — Thủ công, Quét QR, SePay Webhook)
```sql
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
```

### 2.7. `goals` (Mục tiêu Dài hạn / Tháng / Ngày)
```sql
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
```

### 2.8. `daily_reflections` & `user_reflection_stats` (Việc tốt 1–5 & Điều chưa tốt 1–2 + Điểm & Chuỗi)
```sql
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
```

### Quy tắc nghiệp vụ bắt buộc (Enforce trong DB Transaction của Backend):
1. **Việc tốt (`type = 'good'`):**
   - Mỗi `(user_id, log_date)` tối đa **5 bản ghi** (trả lỗi `422 LIMIT_EXCEEDED` nếu cố thêm bản ghi thứ 6).
   - Mốc tối thiểu để giữ chuỗi (streak): **>= 1 việc tốt/ngày**.
   - Điểm thưởng: việc tốt đầu tiên trong ngày `+10đ`, các việc tốt thứ 2..5 mỗi việc `+5đ`.
   - Bonus chuỗi: đạt `current_streak` = 3 ngày (`+15đ`), 7 ngày (`+40đ`), 30 ngày (`+150đ`).
2. **Điều chưa tốt (`type = 'bad'`):**
   - Mỗi `(user_id, log_date)` tối đa **2 bản ghi** (trả lỗi `422 LIMIT_EXCEEDED` nếu cố thêm bản ghi thứ 3 — tránh suy nghĩ tiêu cực).
   - Khuyến khích tối thiểu **1 điều/ngày**; khi ngày đó có `>= 1 việc tốt` VÀ `>= 1 điều chưa tốt` → trạng thái ngày là `daily_complete = true` (`+5đ` bonus hoàn thiện nhật ký ngày, chỉ cộng 1 lần/ngày).
