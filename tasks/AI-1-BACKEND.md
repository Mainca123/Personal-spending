# NHIỆM VỤ CHO AI 1 — BACKEND CORE, DATABASE, SECURITY & SEPAY WEBHOOK

> **Tài liệu bắt buộc đọc trước khi code:**
> - `docs/01-SYSTEM-ARCHITECTURE.md`
> - `docs/02-DATABASE-SCHEMA.md`
> - `docs/03-API-CONTRACTS.md`

## 1. Phạm vi sở hữu file (CHỐNG XUNG ĐỘT)
- **ĐƯỢC PHÉP tạo/sửa:** Tất cả file bên trong `backend/**` (và `docker-compose.yml` ở thư mục gốc nếu cần chạy PostgreSQL local).
- **TUYỆT ĐỐI KHÔNG sửa:** `docs/**`, `tasks/**`, `frontend/**`, `tests/**`.
- **TUYỆT ĐỐI KHÔNG tự ý đổi** tên endpoint, tên trường JSON hay mã lỗi đã chốt trong `docs/03-API-CONTRACTS.md`.

---

## 2. Yêu cầu kỹ thuật & hiệu năng (100+ CCU trên Server nhỏ)
- **Stack:** Node.js 22 + **Fastify 5** + TypeScript + **PostgreSQL** + **Drizzle ORM** + **Zod** + **LRU Cache (`lru-cache`)**.
- **Pool DB:** `pg.Pool` với `max: 15`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`.
- **Caching:**
  - Cache danh mục `vietnam_banks` trong RAM (TTL 24h).
  - Cache `stats/overview` và `budgets` theo key `${userId}:${month}` trong LRU Cache (`max: 500`, `ttl: 45_000ms`), **invalidate ngay lập tức** khi có bất kỳ mutation nào trên `transactions`, `budgets`, `categories`, hoặc từ `SePay webhook`.
- **Bảo mật bắt buộc (OWASP):**
  - `@fastify/helmet`, `@fastify/cors` (whitelist `FRONTEND_URL`), `@fastify/cookie`, `@fastify/rate-limit` (Auth: 10 req/phút/IP; API thường: 120 req/phút/user; Webhook: 60 req/phút/IP).
  - Password hash bằng `argon2` (hoặc `bcryptjs` cost 12 nếu môi trường Windows không build native được).
  - Access Token JWT (`15m`) + Refresh Token (`14d`) lưu trong cookie `HttpOnly; SameSite=Lax; Secure (prod)` + token rotation + lưu SHA-256 hash trong bảng `refresh_tokens`.
  - **Chống IDOR:** 100% query đọc/sửa/xóa tài nguyên của user phải có điều kiện `eq(table.userId, request.user.id)`.
  - **SePay Webhook:** Kiểm tra header `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>` bằng `crypto.timingSafeEqual`, chống trùng lặp bằng `sepay_tx_id` (`UNIQUE`).
  - Global error handler chuẩn hóa lỗi `{ success: false, error: { code, message } }`, không bao giờ lộ stack trace ở production.

---

## 3. Danh sách đầu việc chi tiết

### Phần A: Khởi tạo dự án & Database (`backend/src/db/`)
1. Khởi tạo `backend/package.json`, `tsconfig.json`. File mẫu `backend/.env.example` **đã được tạo sẵn** — bắt buộc đọc toàn bộ biến môi trường từ `process.env` và validate ngay khi khởi động bằng **Zod** tại `backend/src/config/env.ts` (không bao giờ hardcode URL DB, JWT secret, CORS origin, SePay API Key, pool size hay TTL cache).
2. Viết đầy đủ Drizzle schema (`backend/src/db/schema.ts`) khớp 100% `docs/02-DATABASE-SCHEMA.md` (đầy đủ UUID PK, `BIGINT` cho tiền, `CHECK`, `UNIQUE`, Partial Unique Index cho `budgets`, Composite Indexes cho `transactions`, `goals`, `daily_reflections`).
3. Viết migration SQL & script `backend/src/db/seed.ts` nạp 16 ngân hàng Việt Nam phổ biến (ưu tiên `VietinBank` với `requires_sevqr: true, supports_sepay_out: true`).

### Phần B: Module Auth & Tự động tạo danh mục mặc định (`backend/src/modules/auth/`)
1. Triển khai đủ 5 endpoint: `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`.
2. Khi user mới đăng ký thành công (trong 1 DB transaction): tự tạo 8 danh mục chi tiêu mặc định + 1 dòng khởi tạo trong `user_reflection_stats`.

### Phần C: Module Ngân hàng, Danh mục, Ngân sách & Thống kê (`banks/`, `categories/`, `budgets/`, `stats/`)
1. `GET /api/v1/banks/catalog` + CRUD `/api/v1/banks/accounts` (khi đặt `isDefault: true`, tự bỏ `isDefault` của các tài khoản khác của cùng user trong 1 transaction).
2. CRUD `/api/v1/categories`.
3. CRUD `/api/v1/budgets`:
   - Hỗ trợ cả ngân sách chung cả tháng (`categoryId = null`) và ngân sách từng danh mục (`categoryId != null`).
   - Endpoint `GET /api/v1/budgets?month=YYYY-MM` dùng 1 câu SQL aggregate (`SUM(amount)`) chỉ tính giao dịch `direction = 'out' AND status = 'confirmed'` trong tháng đó để trả về `spentAmount`, `remainingAmount`, `percentUsed`, và `alertLevel` (`safe` / `warning` / `exceeded`).
4. `GET /api/v1/stats/overview?month=YYYY-MM`:
   - Trả về đầy đủ `DashboardStats` (tổng chi, tổng thu, so sánh tháng trước, phân bổ theo danh mục, xu hướng chi theo ngày trong tháng, số lượng ngân sách đang cảnh báo/vượt). Dùng SQL aggregation + LRU cache.

### Phần D: Module Khoản chi, QR Hybrid & SePay Webhook (`transactions/`, `webhooks/`)
1. CRUD `/api/v1/transactions` (hỗ trợ phân trang, lọc theo `month`, `categoryId`, `status`, `direction`, `search`).
2. Luồng **Quét QR Hybrid (Phương án 2)**:
   - `POST /api/v1/transactions/qr-init`:
     - Nếu `qrType === 'static' && modifiable === true` VÀ ngân hàng user chọn có `sepayEnabled === true`: sinh `trackingCode` duy nhất dạng `${bank.sepayPrefix || 'SEVQR'} CT${random6Chars}`, tạo transaction `status = 'pending'`, trả về `finalDescription = trackingCode` và `willAutoConfirmBySePay = true`.
     - Ngược lại (`qr_dynamic` hoặc `modifiable === false` hoặc không bật SePay): tạo transaction `status = 'pending'`, giữ nguyên `originalDescription`, `trackingCode = null`, `willAutoConfirmBySePay = false`.
   - `GET /api/v1/transactions/:id`: cho FE polling trạng thái.
   - `PATCH /api/v1/transactions/:id/confirm`: chốt giao dịch `pending -> confirmed` với số tiền/danh mục/mô tả cuối cùng user xác nhận.
   - `PATCH /api/v1/transactions/:id/cancel`: đổi `pending -> cancelled`.
3. `POST /api/webhooks/sepay`:
   - Xác thực `Apikey` bằng `timingSafeEqual`.
   - Idempotency bằng `sepay_tx_id`.
   - Nếu `transferType === 'out'`, trích mã `CT[A-Z0-9]{4,8}` từ `content`/`description` để tự động chốt bản ghi `pending` tương ứng (hoặc tạo mới nếu khớp `accountNumber`). Luôn trả `200 { "success": true }`.

### Phần E: Module Mục tiêu & Việc tốt/Chưa tốt (`goals/`, `reflections/`)
1. CRUD `/api/v1/goals`, `GET /api/v1/goals/summary`, `PATCH /api/v1/goals/:id/toggle` (cập nhật `is_completed` & `completed_at`).
2. CRUD `/api/v1/reflections` + `GET /api/v1/reflections/history?month=YYYY-MM`:
   - **Enforce giới hạn cứng trong DB transaction:**
     - `type = 'good'`: tối đa **5/ngày** (vượt trả `422 GOOD_LIMIT_EXCEEDED`).
     - `type = 'bad'`: tối đa **2/ngày** (vượt trả `422 BAD_LIMIT_EXCEEDED`).
   - **Engine tính điểm & chuỗi (`backend/src/utils/reflection-engine.ts`):**
     - Việc tốt #1 trong ngày: `+10đ` + cập nhật `current_streak` (nếu `last_qualified_date` là hôm qua thì `+1`, nếu đã là hôm nay thì giữ nguyên, ngược lại reset về `1`) và `longest_streak`.
     - Việc tốt #2..#5: `+5đ` mỗi việc.
     - Bonus mốc chuỗi: khi `current_streak` chạm `3` (`+15đ`), `7` (`+40đ`), `30` (`+150đ`).
     - Bonus hoàn thiện ngày: khi ngày đó lần đầu đạt đủ `>= 1 việc tốt` VÀ `>= 1 điều chưa tốt` → `+5đ`.
     - Khi xóa 1 bản ghi (`DELETE /api/v1/reflections/:id`), tự động trừ lại điểm tương ứng và tính lại `current_streak` chính xác nếu ngày đó tụt xuống `0` việc tốt.

### Phần F: Kiểm thử (Tests)
- Viết unit/integration test (`vitest`) trong `backend/tests/` cho:
  1. Quy tắc giới hạn 5 việc tốt / 2 điều chưa tốt & tính điểm/streak.
  2. Tính toán `alertLevel` ngân sách (`safe` / `warning` / `exceeded`).
  3. SePay Webhook: sai `Apikey` trả 401, gửi trùng `sepay_tx_id` không tạo duplicate, khớp `SEVQR CTxxxx` tự chốt `pending -> confirmed`.
  4. Chống IDOR (User B không đọc/sửa/xóa được dữ liệu của User A).

---

## 4. Tiêu chí hoàn thành (Definition of Done)
- `npm run build` và `npm test` trong `backend/` chạy xanh 100%, không lỗi TypeScript.
- Có `GET /health` kiểm tra kết nối DB thành công.
- Toàn bộ endpoint khớp 100% `docs/03-API-CONTRACTS.md`.
