# 01. Kiến trúc Hệ thống, Hiệu năng, Bảo mật & Thiết kế UI Adaptive

## 1. Mục tiêu kiến trúc

- **Siêu nhẹ cho server nhỏ (512MB–1GB RAM, 1 vCPU):** Phục vụ ổn định **100+ người dùng đồng thời (CCU)**, độ trễ API trung bình `< 80ms`, không nghẽn cổ chai RAM/CPU.
- **Mở rộng linh hoạt (Modular Monolith):** Code tách theo domain (`auth`, `banks`, `budgets`, `expenses`, `qr`, `goals`, `reflections`), dễ thêm module mới hoặc tách microservice về sau mà không phải đập đi xây lại.
- **Trải nghiệm Adaptive riêng biệt:** Phân biệt rõ **Điện thoại (iOS/Android)** và **Laptop/Desktop** về bố cục, điều hướng và tương tác.
- **Giải quyết triệt để bài toán VietQR + SePay (Phương án 2 — Hybrid):** Hỗ trợ nhận diện QR tĩnh/QR động, chỉ tự động gắn `SEVQR` khi an toàn, không bao giờ làm hỏng mã đơn hàng của QR merchant, tự động quay lại web để xác nhận giao dịch.

---

## 2. Tech Stack tối ưu

| Tầng | Công nghệ | Lý do lựa chọn cho server nhỏ 100+ CCU |
| :--- | :--- | :--- |
| **Backend Runtime** | **Node.js 22 LTS + Fastify 5 + TypeScript** | Fastify nhanh gấp 2–3x Express, tốn chỉ ~40–60MB RAM khi chạy, tích hợp sẵn schema serialization (`fast-json-stringify`) cực nhanh. |
| **ORM & Database** | **PostgreSQL 16 + Drizzle ORM** | Drizzle không có binary engine nặng RAM như Prisma (~0 overhead), sinh SQL thuần tối ưu, dễ viết composite index & aggregate query. |
| **Validation** | **Zod** | Chia sẻ schema validation rõ ràng, bảo vệ 100% đầu vào API. |
| **Caching** | **In-memory LRU Cache (`lru-cache`)** | Không cần tốn thêm RAM cho Redis trên server nhỏ; cache summary dashboard & danh mục ngân hàng theo TTL ngắn (30–60s), tự động invalidate khi user ghi dữ liệu. Có interface abstraction để nâng cấp lên Redis ngay khi scale ngang. |
| **Frontend** | **React 19 + Vite + TypeScript + Tailwind CSS v4** | Build ra file tĩnh siêu nhẹ (deploy Cloudflare Pages / Nginx / serve trực tiếp), hỗ trợ PWA cho iOS Home Screen. |
| **State & Data** | **TanStack Query v5 + Zustand** | Cache client thông minh, Optimistic UI (bấm hoàn thành mục tiêu/việc tốt phản hồi tức thì 0ms), giảm số request thừa lên server. |
| **Biểu đồ** | **Recharts** (hoặc Chart.js nhẹ) | Lazy-load chỉ khi vào màn hình Thống kê/Dashboard. |
| **Quét QR** | **`html5-qrcode`** (lazy-load) + **Custom EMVCo VietQR TLV Parser** | Chỉ tải thư viện camera khi user bấm nút Quét QR; parser TLV viết thuần TypeScript (~2KB) không phụ thuộc thư viện nặng. |

---

## 3. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart TB
    subgraph Client["Trình duyệt / PWA (Adaptive UI)"]
        M["Mobile View (< 768px)\nBottom Nav + Nút QR Nổi + Bottom Sheet"]
        D["Desktop View (>= 1024px)\nSidebar + Multi-column Dashboard"]
    end

    subgraph Edge["Reverse Proxy / HTTPS (Nginx / Cloudflare / Render)"]
        RP["TLS Termination + Gzip/Brotli + Static Cache"]
    end

    subgraph API["Fastify Modular Monolith (1 process, ~60MB RAM)"]
        MW["Security Layer\nHelmet + CORS + Rate Limit + JWT Auth"]
        MOD_FIN["Finance Module\nBanks / Categories / Budgets / Expenses / QR"]
        MOD_GOAL["Goals Module\nLong-term / Monthly / Daily"]
        MOD_REF["Reflections Module\nGood (1-5) / Bad (1-2) / Points & Streak"]
        MOD_HOOK["SePay Webhook Receiver\nTimingSafe Apikey + Idempotency"]
        CACHE["LRU Cache Layer\nDashboard Summary / Bank Catalog"]
    end

    DB[("PostgreSQL 16\nConnection Pool (max 15)\nComposite Indexes")]
    SEPAY["SePay Webhook Server"]
    BANKAPP["App Ngân hàng\n(VietinBank iPay / VietQR)"]

    M & D --> RP --> MW
    MW --> MOD_FIN & MOD_GOAL & MOD_REF
    MOD_FIN & MOD_GOAL & MOD_REF --> CACHE --> DB
    SEPAY -- "POST /api/webhooks/sepay\n(SEVQR cho QR tĩnh)" --> MOD_HOOK --> DB
    M -. "Deeplink mở App\n& visibilitychange quay lại" .-> BANKAPP
```

---

## 4. Cấu trúc thư mục chuẩn (Phân chia ranh giới 3 AI)

```text
QuanLyChiTieu/
├── docs/                                   # Tài liệu thiết kế (Contract đóng băng)
│   ├── 01-SYSTEM-ARCHITECTURE.md
│   ├── 02-DATABASE-SCHEMA.md
│   └── 03-API-CONTRACTS.md
├── tasks/                                  # File giao việc cho 3 AI
│   ├── AI-1-BACKEND.md
│   ├── AI-2-FRONTEND-CORE-EXPENSE-QR.md
│   └── AI-3-FRONTEND-GOALS-REFLECTIONS-QA.md
├── backend/                                # [ĐỘC QUYỀN AI 1]
│   ├── src/
│   │   ├── config/                         # env, db pool, cache
│   │   ├── db/                             # schema.ts, migrations/, seed.ts
│   │   ├── plugins/                        # auth, security, rateLimit, errorHandler
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── banks/
│   │   │   ├── categories/
│   │   │   ├── budgets/
│   │   │   ├── transactions/
│   │   │   ├── webhooks/                   # SePay webhook receiver
│   │   │   ├── stats/
│   │   │   ├── goals/
│   │   │   └── reflections/
│   │   ├── utils/                          # streak, budget-alert, crypto
│   │   └── server.ts
│   ├── tests/
│   └── package.json
├── frontend/                               # [AI 2 sở hữu khung + Finance/QR; AI 3 sở hữu Goals/Reflections]
│   ├── public/                             # manifest.webmanifest, icons PWA
│   ├── src/
│   │   ├── components/
│   │   │   ├── layout/                     # [AI 2] AppShell, MobileBottomNav, DesktopSidebar
│   │   │   └── ui/                         # [AI 2] Button, Card, Modal, BottomSheet, ProgressBar, Badge, Toast
│   │   ├── lib/                            # [AI 2] api.ts, vietqr.ts, deeplink.ts, format.ts
│   │   ├── hooks/                          # [AI 2] useDeviceType.ts, useReturnFromBank.ts
│   │   ├── features/
│   │   │   ├── auth/                       # [AI 2]
│   │   │   ├── dashboard/                  # [AI 2] DashboardPage.tsx
│   │   │   │   └── widgets/                # [ĐỘC QUYỀN AI 3] TodayGoalsWidget.tsx, TodayReflectionWidget.tsx
│   │   │   ├── expenses/                   # [AI 2]
│   │   │   ├── budgets/                    # [AI 2]
│   │   │   ├── banks/                      # [AI 2]
│   │   │   ├── qr-scanner/                 # [AI 2]
│   │   │   ├── goals/                      # [ĐỘC QUYỀN AI 3] GoalsPage.tsx + components
│   │   │   └── reflections/                # [ĐỘC QUYỀN AI 3] ReflectionsPage.tsx + components
│   │   ├── App.tsx                         # [AI 2]
│   │   └── main.tsx                        # [AI 2]
│   └── package.json                        # [AI 2]
└── tests/                                  # [ĐỘC QUYỀN AI 3] E2E / Integration test scripts & QA checklist
```

---

## 5. Thiết kế Giao diện Adaptive (Điện thoại vs Laptop)

Hệ thống dùng hook `useDeviceType()` (kết hợp media query `< 768px` Mobile, `768px–1023px` Tablet, `>= 1024px` Desktop + nhận diện `pointer: coarse` cảm ứng) để render cấu trúc UI tối ưu theo thiết bị, **không dùng chung 1 layout gượng ép**:

### 5.1. Giao diện Điện thoại (`< 768px` — Ưu tiên thao tác 1 tay & iOS PWA)
- **Điều hướng dưới cùng (Bottom Navigation Bar cố định, có `env(safe-area-inset-bottom)`):**
  1. `Tổng quan` (Dashboard)
  2. `Chi tiêu` (Giao dịch + Ngân sách)
  3. **Nút Quét QR nổi bật ở giữa (Floating Action Button hình tròn nâng cao)** — 1 chạm mở thẳng Camera Quét QR!
  4. `Mục tiêu` (Dài hạn / Tháng / Ngày)
  5. `Việc tốt` (Nhật ký tốt/chưa tốt + Điểm & Streak)
- **Tương tác Form:** Dùng **Bottom Sheet** trượt từ dưới lên cho thêm nhanh khoản chi, xác nhận QR, ghi việc tốt, đổi trạng thái mục tiêu.
- **Danh sách giao dịch:** Dạng Card gọn gàng theo ngày, hỗ trợ nút hành động nhanh, cỡ chữ và vùng chạm tối thiểu `44x44px` theo chuẩn Apple HIG.

### 5.2. Giao diện Laptop / Desktop (`>= 1024px` — Tối ưu mật độ thông tin & đa nhiệm)
- **Sidebar trái cố định (240px)** hiển thị đủ: Tổng quan, Chi tiêu & Giao dịch, Ngân sách & Danh mục, Quét QR / Nhập nhanh, Ngân hàng đã nối, Mục tiêu & Công việc, Việc tốt & Điểm thưởng, Cài đặt.
- **Header trên cùng:** Chọn tháng nhanh (`< Tháng 12/2026 >`), nút `+ Ghi chi tiêu` và `Quét QR` (hỗ trợ upload ảnh QR từ máy tính hoặc bật webcam), huy hiệu Streak & Điểm hiện tại.
- **Bố cục lưới 2–3 cột:**
  - Dashboard: Hàng 1 gồm 4 KPI Cards (Tổng chi tháng, Còn lại trong ngân sách, Tiến độ mục tiêu hôm nay, Chuỗi việc tốt & Điểm); Hàng 2 gồm Biểu đồ chi tiêu (trái 65%) + Cảnh báo ngân sách danh mục (phải 35%); Hàng 3 gồm Widget Mục tiêu hôm nay + Widget Việc tốt hôm nay + Giao dịch gần đây.
  - Bảng giao dịch dạng Data Table đầy đủ cột (Ngày giờ, Danh mục, Nội dung, Ngân hàng, Trạng thái, Số tiền, Thao tác).

### 5.3. Hệ thống Cảnh báo Ngân sách dễ nhận diện
- **An toàn (`< 75%`):** Màu xanh lá (`emerald-500`), thanh tiến trình xanh.
- **Cảnh báo (`75% – 99%`):** Màu cam/vàng (`amber-500`), badge `Sắp vượt ngân sách`, hiện nhắc nhẹ khi chọn danh mục này lúc quét QR.
- **Vượt ngân sách (`>= 100%`):** Màu đỏ (`rose-500`), banner cảnh báo nổi bật trên Dashboard + số tiền vượt (`Vượt 250.000đ`), rung/nhấn mạnh khi sắp chi thêm vào danh mục đã vượt.

---

## 6. Luồng Quét Mã QR Nhanh & SePay Hybrid (Phương án 2)

```mermaid
sequenceDiagram
    actor U as Người dùng (iOS/Mobile)
    participant W as Web App (QR Scanner)
    participant API as Backend API
    participant B as App Ngân hàng (VietinBank iPay)
    participant SP as SePay Webhook

    U->>W: Bấm nút Quét QR & quét mã VietQR
    W->>W: Parse EMVCo TLV (Bank BIN, STK, Số tiền, Nội dung, Tag 01)
    W->>U: Hiển thị người nhận + chọn Ngân hàng đã nối + chọn Danh mục (+ cảnh báo ngân sách)
    alt QR Tĩnh (tag 01 = "11", không có mã đơn) & Ngân hàng có bật SePay SEVQR
        W->>U: Thông báo XANH: "QR tĩnh — Tự động gắn mã SEVQR để SePay tự chốt"
        U->>W: Bấm "Mở app ngân hàng"
        W->>API: POST /api/transactions/qr-init (status=pending, tracking_code="SEVQR CTxxxx")
        W->>W: Lưu session pending vào localStorage
        W->>B: Mở Deeplink kèm STK + số tiền + nội dung "SEVQR CTxxxx"
        U->>B: Xác nhận chuyển tiền trên App Ngân hàng
        B-->>SP: Đẩy biến động tiền ra (vì có SEVQR)
        SP->>API: POST /api/webhooks/sepay (transferType="out", content chứa "SEVQR CTxxxx")
        API->>API: Tự động đổi pending -> confirmed & cập nhật số tiền thực tế
    else QR Động (tag 01 = "12") hoặc có sẵn nội dung mã đơn hoặc không dùng SePay
        W->>U: Thông báo VÀNG: "QR động/có nội dung cố định — Giữ nguyên nội dung gốc"
        U->>W: Bấm "Mở app ngân hàng"
        W->>API: POST /api/transactions/qr-init (status=pending, giữ nguyên nội dung gốc)
        W->>W: Lưu session pending vào localStorage
        W->>B: Mở Deeplink giữ nguyên nội dung gốc (+ nút Copy nhanh dự phòng)
        U->>B: Xác nhận chuyển tiền trên App Ngân hàng
    end
    U->>W: Quay lại tab Web (bắt sự kiện visibilitychange / focus)
    W->>API: Kiểm tra trạng thái giao dịch pending
    alt Đã được SePay tự chốt (status = confirmed)
        W->>U: Hiện thông báo "Đã tự động ghi nhận giao dịch qua SePay!"
    else Vẫn đang pending
        W->>U: Hiện Bottom Sheet: Nhập/sửa số tiền thực tế + Nút "Xác nhận đã chuyển khoản"
        U->>W: Bấm Xác nhận
        W->>API: PATCH /api/transactions/:id/confirm
    end
```

---

## 7. Chiến lược Hiệu năng (Chịu tải 100+ CCU trên Server nhỏ)

1. **Database Connection Pooling:** Giới hạn `pg.Pool` ở `max: 15` kết nối, `idleTimeoutMillis: 30000`, tránh cạn RAM PostgreSQL.
2. **Indexing chuẩn xác:** Mọi truy vấn theo user đều đi qua Composite Index bắt đầu bằng `user_id` (xem chi tiết tại `docs/02-DATABASE-SCHEMA.md`). Không dùng `SELECT *` trên các bảng lớn.
3. **Aggregation trong SQL:** Thống kê tháng, tổng chi theo danh mục, tỷ lệ ngân sách được tính bằng 1 câu SQL `GROUP BY` duy nhất thay vì load hàng nghìn dòng về Node.js rồi lặp.
4. **LRU Cache phân tầng:**
   - Danh sách ngân hàng VN: cache vĩnh viễn trong RAM (dữ liệu tĩnh).
   - Dashboard Summary & Budget Status của từng `user_id`: cache TTL `45s` trong LRU Cache (`max: 500` entries), **invalidate ngay lập tức** khi user tạo/sửa/xóa giao dịch, ngân sách hoặc nhận webhook SePay.
5. **Frontend chống giật lag:**
   - Code splitting theo route (`React.lazy` cho QR Scanner, Charts, Goals, Reflections).
   - Optimistic Update cho toggle mục tiêu & thêm việc tốt.
   - Gzip/Brotli compression + HTTP caching headers cho file JS/CSS có hash.

---

## 8. Chiến lược Bảo mật (OWASP Top 10)

1. **Authentication & Session:**
   - Mật khẩu băm bằng **Argon2id** (hoặc `bcryptjs` cost 12 nếu môi trường không build native).
   - Access Token JWT hết hạn ngắn (**15 phút**), Refresh Token dài hạn (**14 ngày**) lưu trong cookie `HttpOnly; Secure; SameSite=Lax`, có cơ chế **Token Rotation** và lưu bản băm SHA-256 trong bảng `refresh_tokens` để thu hồi khi đăng xuất/nghi ngờ bị đánh cắp.
2. **Chống IDOR (Broken Object Level Authorization):**
   - 100% endpoint thao tác tài nguyên cá nhân đều lọc bắt buộc `AND user_id = req.user.id`. Không bao giờ tin `user_id` gửi từ body client.
3. **Bảo mật SePay Webhook:**
   - Bắt buộc kiểm tra header `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>` bằng `crypto.timingSafeEqual` (chống timing attack).
   - Chống ghi trùng giao dịch (Idempotency) bằng cột `sepay_tx_id` đặt `UNIQUE` trong DB.
   - Luôn phản hồi HTTP `200` với `{"success": true}` trong `< 1 giây` để tránh SePay retry spam.
4. **Chống Brute-force, XSS, SQLi, CSRF:**
   - `@fastify/rate-limit`: Login/Register tối đa `10 req/phút/IP`, API thường `120 req/phút/user`, Webhook `60 req/phút/IP`.
   - `@fastify/helmet` với CSP chặt chẽ, `X-Content-Type-Options: nosniff`.
   - `@fastify/cors` chỉ whitelist đúng `FRONTEND_URL` trong `.env`.
   - Drizzle ORM parameterized queries 100% chống SQL Injection; Zod validate nghiêm ngặt mọi body/query/params (chặn số tiền âm, vượt quá giới hạn ký tự, vượt quá 5 việc tốt / 2 điều chưa tốt).
   - Không trả stack trace, tên bảng DB hay thông tin nhạy cảm ra HTTP response ở môi trường production.
