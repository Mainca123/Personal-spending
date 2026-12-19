<div align="center">

# Personal Spending — Quản Lý Chi Tiêu & Phát Triển Bản Thân

**Ứng dụng web quản lý tài chính cá nhân tích hợp quét mã VietQR thông minh (Hybrid SePay Webhook), quản lý mục tiêu 3 cấp và nhật ký rèn luyện bản thân có tích điểm & chuỗi Streak.**

[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)](https://fastify.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com)

</div>

---

## Tính năng nổi bật

### Gợi ý chi tiêu và nhắc việc

- Trong **Ngân sách**, dùng 9Router để phân tích khoản chi và đề xuất hạn mức. Người dùng xem, chỉnh và lưu từng đề xuất.
- Trong **Mục tiêu**, liên kết ngày với tháng và tháng với dài hạn. Gọn kiểm tra đánh giá AI mới nhất trước khi cho hoàn thành mục tiêu dài hạn.
- Trong **Cài đặt**, chọn giờ nhắc qua email và tần suất kèm phân tích AI. Gọn bỏ qua ngày đã hoàn tất mọi việc.

Xem [hướng dẫn cấu hình 9Router, Resend và kiểm thử trên điện thoại](docs/04-AI-REMINDERS.md). Cần cấu hình 9Router để mở nút hoàn thành mục tiêu dài hạn.

### 1. Quản lý Chi tiêu & Ngân sách thông minh
- **Ngân sách linh hoạt:** Thiết lập ngân sách **chung cho cả tháng** và **theo từng danh mục** với thanh tiến trình trực quan.
- **Cảnh báo ngân sách 3 cấp:** Tự động đánh dấu **An toàn** (xanh), **Sắp vượt** (cam) và **Vượt ngân sách** (đỏ) ngay trên Dashboard lẫn khi chọn danh mục lúc quét QR.
- **Thống kê tổng quan:** Biểu đồ phân bổ chi tiêu theo danh mục, xu hướng chi theo ngày trong tháng, so sánh với tháng trước.
- **CRUD đầy đủ:** Danh mục chi tiêu (icon & màu tùy chỉnh), khoản chi thủ công, và danh sách 16+ ngân hàng Việt Nam phổ biến.

### 2. Quét mã VietQR nhanh & SePay Hybrid (Không xung đột QR động)
- **Tự động đọc chuẩn EMVCo VietQR (TLV):** Nhận diện chính xác ngân hàng nhận, số tài khoản, số tiền, nội dung gốc và phân biệt **QR Tĩnh (`tag 01 = 11`)** vs **QR Động (`tag 01 = 12`)**.
- **Xử lý thông minh 2 luồng:**
  - **QR Tĩnh (có thể thêm nội dung):** Tự động gắn mã `SEVQR CTxxxx` nếu ngân hàng bật SePay để tự động chốt giao dịch qua Webhook.
  - **QR động hoặc có nội dung cố định** giữ nguyên mã đơn. Gọn yêu cầu nhập tiền nếu mã chưa có số tiền. QR cho phép đổi nội dung chuyển bước nhập tiền sang ngân hàng.
- Ghi chú khoản chi chỉ lưu trong Gọn. Sổ chi hiển thị mã giao dịch từ ngân hàng hoặc mã nhập tay từ biên lai. Danh sách tên và logo lưu tại ứng dụng lấy từ [VietQR API Banks](https://www.vietqr.io/api-bank).
- **Mở app ngân hàng & Tự quay lại web:** Mở Deeplink trực tiếp sang app ngân hàng đã nối (VietinBank iPay, VCB, MB, TPBank...); khi chuyển xong quay lại tab web sẽ tự động kiểm tra trạng thái SePay hoặc bật Bottom Sheet xác nhận 1 chạm.

### 3. Mục tiêu & Công việc (3 cấp)
- Quản lý **Mục tiêu dài hạn**, **Mục tiêu tháng** và **Mục tiêu ngày** (có thể liên kết phân cấp).
- Nút chuyển đổi **Đã hoàn thành / Chưa hoàn thành** phản hồi tức thì (Optimistic UI) kèm % tiến độ.

### 4. Nhật ký Việc tốt & Điều cần cải thiện (Điểm thưởng & Streak)
- **Việc tốt trong ngày:** Tối thiểu **1 việc/ngày** để giữ chuỗi Streak, tối đa **5 việc/ngày** (`+10đ` việc đầu, `+5đ` mỗi việc tiếp theo, bonus mốc chuỗi 3 / 7 / 30 ngày).
- **Điều chưa tốt cần cải thiện:** Tối thiểu **1**, tối đa **2 điều/ngày** (kèm kế hoạch cải thiện) giúp nhìn lại bản thân tích cực mà không tạo áp lực tiêu cực.
- **Lịch sử tháng (Calendar Heatmap)** theo dõi trực quan chuỗi ngày duy trì thói quen.

### 5. Giao diện Adaptive (Điện thoại iOS/Android PWA vs Laptop)
- **Điện thoại (`< 768px`):** Bottom Navigation Bar chuẩn safe-area iOS, **nút Quét QR nổi bật ở giữa**, Bottom Sheet thao tác 1 tay.
- **Laptop/Desktop (`>= 1024px`):** Sidebar cố định, Dashboard đa cột, bảng Data Table đầy đủ bộ lọc.

---

## Kiến trúc & Tối ưu cho Server nhỏ (100+ CCU)

| Thành phần | Công nghệ | Điểm tối ưu |
| :--- | :--- | :--- |
| **Backend** | Node.js 22 + Fastify 5 + TypeScript | Siêu nhẹ (~50MB RAM), nhanh gấp 2–3x Express |
| **Database** | PostgreSQL 16 + Drizzle ORM | Zero-overhead ORM, Composite Indexes, SQL Aggregation |
| **Caching** | In-memory LRU Cache (`lru-cache`) | Cache Dashboard & Bank Catalog (TTL 45s), tự invalidate khi ghi |
| **Frontend** | React 19 + Vite + Tailwind CSS v4 + TanStack Query | Code-splitting (lazy load QR & Charts), Optimistic UI, PWA |
| **Bảo mật** | JWT + HttpOnly Refresh Cookie Rotation, Argon2id, Helmet, Rate Limit, TimingSafe Webhook | Chống IDOR, SQLi, XSS, Brute-force, trùng lặp Webhook (Idempotency) |

> Xem tài liệu chi tiết tại: [Kiến trúc hệ thống](docs/01-SYSTEM-ARCHITECTURE.md) · [Thiết kế CSDL](docs/02-DATABASE-SCHEMA.md) · [Hợp đồng API](docs/03-API-CONTRACTS.md)

---

## Cấu trúc dự án

```text
Personal-spending/
├── backend/                  # Fastify API, Drizzle schema, migrations, seed & tests
├── frontend/                 # React 19 PWA, Adaptive UI, VietQR parser & Nginx config
├── deploy/render/            # Nginx template & entrypoint cho Render all-in-one
├── docs/                     # Tài liệu kiến trúc, ERD & API contract
├── tests/                    # End-to-end API smoke test & QA checklist
├── Dockerfile                # Image gộp Frontend + Backend (1 Web Service trên Render)
├── render.yaml               # 1-Click Render Blueprint (Web + PostgreSQL Free)
├── docker-compose.yml        # Chạy full-stack local trên cổng 8080
└── docker-compose.vps.yml    # Deploy production lên VPS (Portainer + Nginx Proxy Manager)
```

---

## Chạy nhanh trên Local bằng Docker (Khuyên dùng)

Yêu cầu: [Docker Desktop](https://www.docker.com/products/docker-desktop/)

```bash
docker compose up -d --build
```

Sau khi 3 container (`chitieu-postgres`, `chitieu-backend`, `chitieu-web`) báo `healthy`, mở trình duyệt tại:
- **Ứng dụng:** `http://localhost:8080`
- **Healthcheck:** `http://localhost:8080/health`

Tắt hệ thống:
```bash
docker compose down
```

---

## Deploy lên Render (Test / Staging 1-Click)

Dự án đi kèm sẵn [`render.yaml`](render.yaml) và [`Dockerfile.render`](Dockerfile.render) gộp Frontend + Backend vào **1 Web Service duy nhất** (1 lần cold-start, không lỗi CORS, cookie hoạt động mượt trên iOS Safari):

1. Truy cập [Render Dashboard](https://dashboard.render.com) → **New + → Blueprint**.
2. Chọn repository `Personal-spending` (nhánh `main`).
3. Nhập biến môi trường **`SEPAY_WEBHOOK_API_KEY`** (khớp chuỗi API Key bạn đặt trên `my.sepay.vn`). Các biến khác (`DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL`) được Render tự động sinh và nối sẵn.
4. Bấm **Apply** và chờ build hoàn tất (~2 phút).

---

## Deploy Production lên VPS (Portainer + Nginx Proxy Manager)

1. Vào **Portainer → Stacks → + Add stack → Repository**, trỏ tới repo này với Compose path là **`docker-compose.vps.yml`**.
2. Khai báo các biến môi trường bắt buộc trong Portainer:
   - `POSTGRES_PASSWORD`
   - `JWT_ACCESS_SECRET` *(chuỗi ngẫu nhiên ≥ 32 ký tự)*
   - `JWT_REFRESH_SECRET` *(chuỗi ngẫu nhiên ≥ 32 ký tự)*
   - `SEPAY_WEBHOOK_API_KEY`
   - `FRONTEND_URL` *(vd: `https://chitieu.yourdomain.com`)*
3. Trên **Nginx Proxy Manager**, tạo Proxy Host trỏ về container **`chitieu-web`** cổng **`80`**, bật **Force SSL** và **HTTP/2**.

---

## Cấu hình SePay Webhook

Trên trang quản trị [my.sepay.vn](https://my.sepay.vn) → **Tích hợp WebHooks → Thêm webhook**:
- **URL nhận webhook:** `https://<domain-cua-ban>/api/webhooks/sepay`
- **Loại giao dịch:** `Tất cả` (hoặc `Tiền ra`)
- **Định dạng dữ liệu:** `JSON (application/json)`
- **Tài khoản:** Chọn tài khoản ngân hàng đã liên kết, **tắt** *"Dùng để xác thực thanh toán"* / *"Chỉ gửi khi có mã thanh toán"*.
- **Bảo mật:** Chọn **API Key** và nhập đúng giá trị `SEPAY_WEBHOOK_API_KEY` trong cấu hình server.

---

## Kiểm thử (Testing)

```bash
# Unit & integration tests Backend
cd backend && npm test

# Unit tests VietQR Parser Frontend
cd frontend && npm test

# End-to-End Smoke Test toàn hệ thống (chạy khi Docker local đang mở ở cổng 8080)
SMOKE_BASE_URL=http://localhost:8080 SEPAY_WEBHOOK_API_KEY=local_dev_sepay_webhook_key_12345 node tests/api-smoke-test.mjs
```
