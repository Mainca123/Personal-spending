# NHIỆM VỤ CHO AI 2 — FRONTEND CORE, ADAPTIVE UI, CHI TIÊU, NGÂN SÁCH, NGÂN HÀNG & QUÉT QR

> **Tài liệu bắt buộc đọc trước khi code:**
> - `docs/01-SYSTEM-ARCHITECTURE.md`
> - `docs/03-API-CONTRACTS.md`

## 1. Phạm vi sở hữu file (CHỐNG XUNG ĐỘT)
- **ĐƯỢC PHÉP tạo/sửa:**
  - Khung dự án `frontend/` (`package.json`, `vite.config.ts`, `index.html`, `public/**`, `src/main.tsx`, `src/App.tsx`, `src/styles/**`).
  - `frontend/src/lib/**`, `frontend/src/hooks/**`, `frontend/src/components/**`.
  - `frontend/src/features/auth/**`, `frontend/src/features/dashboard/DashboardPage.tsx`, `frontend/src/features/expenses/**`, `frontend/src/features/budgets/**`, `frontend/src/features/banks/**`, `frontend/src/features/qr-scanner/**`.
- **TUYỆT ĐỐI KHÔNG tạo/sửa:**
  - `backend/**`, `docs/**`, `tasks/**`, `tests/**`.
  - `frontend/src/features/goals/**` (thuộc AI 3).
  - `frontend/src/features/reflections/**` (thuộc AI 3).
  - `frontend/src/features/dashboard/widgets/**` (thuộc AI 3).
- **Cách cắm module của AI 3 mà không bị lỗi compile trước khi AI 3 xong:**
  - Trong `src/App.tsx`, dùng `React.lazy(() => import('./features/goals/GoalsPage'))` và `React.lazy(() => import('./features/reflections/ReflectionsPage'))` bọc trong `<Suspense>`.
  - Trên `DashboardPage.tsx`, nhúng `<TodayGoalsWidget />` và `<TodayReflectionWidget />` từ `./widgets/TodayGoalsWidget` và `./widgets/TodayReflectionWidget`.

---

## 2. Yêu cầu kỹ thuật & Giao diện Adaptive (Mobile vs Laptop)
- **Stack:** React 19 + Vite + TypeScript + Tailwind CSS v4 + **TanStack Query v5** + **Zustand** + **React Router v7** + **Lucide React** + **Recharts** (lazy-load) + **`html5-qrcode`** (lazy-load).
- **PWA sẵn sàng cho iOS Safari:**
  - Cấu hình `index.html` với `viewport-fit=cover`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `manifest.webmanifest`.
- **Phân biệt rõ Điện thoại vs Laptop (`src/hooks/useDeviceType.ts`):**
  - **Mobile (`< 768px`):**
    - `MobileBottomNav` cố định ở đáy (tôn trọng `env(safe-area-inset-bottom)`) với 5 nút: `Tổng quan`, `Chi tiêu`, **Nút Quét QR tròn nổi bật ở giữa**, `Mục tiêu`, `Việc tốt`.
    - Form nhập nhanh dùng **Bottom Sheet** trượt từ dưới lên, vùng chạm tối thiểu `44x44px`.
    - Danh sách giao dịch hiển thị dạng Card theo nhóm ngày.
  - **Laptop / Desktop (`>= 1024px`):**
    - `DesktopSidebar` cố định bên trái (240px) + Topbar chọn tháng (`< Tháng MM/YYYY >`) + nút `+ Ghi chi tiêu` & `Quét QR`.
    - Dashboard dạng lưới đa cột (4 KPI cards + Biểu đồ 65%/Cảnh báo ngân sách 35% + 2 Widget của AI 3 + Giao dịch gần đây).
    - Danh sách giao dịch hiển thị dạng bảng Data Table đầy đủ cột & bộ lọc.

---

## 3. Danh sách đầu việc chi tiết

### Phần A: Khung dự án, API Client & UI Primitives (Ưu tiên làm đầu tiên)
1. Khởi tạo `frontend/` với Vite + React + TypeScript + Tailwind CSS v4. File mẫu `frontend/.env.example` **đã được tạo sẵn** — bắt buộc đọc `VITE_API_BASE_URL`, `VITE_APP_NAME`, `VITE_SEPAY_POLL_INTERVAL_MS`, `VITE_SEPAY_POLL_MAX_ATTEMPTS` qua `import.meta.env` tại `frontend/src/lib/env.ts` (không hardcode API URL).
2. Tạo `src/lib/api.ts`:
   - Export `apiClient` tự gắn `Authorization: Bearer <accessToken>` (lưu trong memory Zustand, không lưu localStorage để chống XSS).
   - Interceptor tự động gọi `POST /api/v1/auth/refresh` (kèm `credentials: 'include'`) khi gặp `401` rồi retry request gốc.
3. Tạo `src/lib/format.ts`: format tiền VNĐ (`125.000đ`), ngày giờ chuẩn `vi-VN`, tính `YYYY-MM` và `YYYY-MM-DD`.
4. Tạo bộ UI Primitives chuẩn trong `src/components/ui/`: `Button`, `Card`, `Badge`, `Input`, `Modal`, `BottomSheet`, `ProgressBar`, `Toast` (để AI 3 có thể tái sử dụng thống nhất style).

### Phần B: Authentication (`src/features/auth/`)
- Trang Đăng nhập / Đăng ký hiện đại, validate bằng Zod, xử lý lỗi tiếng Việt rõ ràng, ProtectedRoute tự động kiểm tra phiên qua `/auth/refresh`.

### Phần C: Dashboard & Thống kê tổng quan (`src/features/dashboard/`)
- Gọi `GET /api/v1/stats/overview?month=YYYY-MM`.
- Hiển thị:
  - Tổng chi tháng, so sánh % với tháng trước, số tiền còn lại trong ngân sách tháng.
  - **Banner cảnh báo ngân sách nổi bật** khi có bất kỳ ngân sách nào ở mức `warning` (cam) hoặc `exceeded` (đỏ).
  - Biểu đồ phân bổ theo danh mục (Donut Chart) & xu hướng chi theo ngày (Area/Bar Chart — lazy load Recharts).
  - Khu vực hiển thị 2 widget của AI 3 (`TodayGoalsWidget`, `TodayReflectionWidget`).

### Phần D: Quản lý Ngân sách, Danh mục & Khoản chi (`budgets/`, `expenses/`)
1. **CRUD Danh mục chi tiêu:** Tạo/sửa/xóa danh mục, chọn icon (Lucide) & màu sắc.
2. **CRUD Ngân sách:**
   - Tạo/sửa/xóa **Ngân sách chung cả tháng** (`categoryId: null`) và **Ngân sách từng danh mục** (`categoryId`).
   - Hiển thị thanh tiến trình màu trực quan: Xanh (`safe`), Cam (`warning` + badge "Sắp vượt"), Đỏ (`exceeded` + badge "Vượt xxx.xxxđ").
3. **CRUD Khoản chi thủ công:**
   - Thêm/sửa/xóa khoản chi, chọn nhanh danh mục, ngân hàng đã nối, số tiền (có nút gợi ý nhanh `+10k`, `+50k`, `+100k`, `000`), ghi chú, ngày giờ.
   - Bộ lọc theo tháng, danh mục, trạng thái (`pending`/`confirmed`), tìm kiếm từ khóa, phân trang.

### Phần E: Chức năng Nối ngân hàng (`src/features/banks/`)
- Lấy danh sách ngân hàng VN từ `GET /api/v1/banks/catalog` (có ô tìm kiếm nhanh theo tên/mã ngân hàng).
- Cho phép thêm/sửa/xóa tài khoản ngân hàng người dùng dùng để chi tiêu (`POST /api/v1/banks/accounts`): chọn ngân hàng, nhập STK, tên chủ TK, tên gợi nhớ, đặt mặc định.
- Có công tắc bật/tắt **SePay Webhook** & hiển thị ghi chú rõ ràng nếu ngân hàng có `requiresSevqr = true` (vd: *"VietinBank yêu cầu tiền tố SEVQR — hệ thống sẽ chỉ tự gắn với QR tĩnh"*).

### Phần F: Chức năng Quét Mã QR Nhanh & Tự quay lại web (`src/features/qr-scanner/` & `src/lib/`)
1. **Parser VietQR EMVCo TLV (`src/lib/vietqr.ts`):**
   - Parse chính xác chuẩn EMVCo theo `docs/03-API-CONTRACTS.md`: `tag 01` (`11` = tĩnh, `12` = động), `tag 38` (Bank BIN + STK nhận), `tag 54` (Số tiền), `tag 59` (Tên người nhận), `tag 62.08` (Nội dung gốc).
   - Trả về object rõ ràng: `{ isValid, qrType: 'static' | 'dynamic', modifiable, bankBin, accountNumber, amount, description, recipientName }`.
2. **Deeplink mở App Ngân hàng (`src/lib/deeplink.ts`):**
   - Tạo URL mở app ngân hàng đã chọn theo chuẩn VietQR App-to-App (`https://dl.vietqr.io/pay?app=<appId>&ba=<account>@<bin>&am=<amount>&tn=<desc>`) tương thích tốt trên iOS Safari & Android.
   - Kèm nút **"Sao chép nhanh STK / Nội dung"** làm phương án dự phòng 1 chạm nếu thiết bị chưa cài app.
3. **Giao diện Quét QR (`QrScannerPage.tsx`):**
   - Hỗ trợ quét trực tiếp bằng **Camera sau** (lazy-load `html5-qrcode`) VÀ **chọn ảnh QR từ thư viện/máy tính** (tiện cho cả iOS lẫn Laptop).
   - Sau khi quét thành công, hiện ngay thẻ xác nhận gồm:
     - Thông tin người nhận (Ngân hàng, STK, Số tiền nếu có).
     - **Hộp thông báo loại QR nổi bật:**
       - Nếu `modifiable = true` & ngân hàng bật SePay: Banner **XANH** (*"QR Tĩnh — Có thể gắn mã `SEVQR` tự động để SePay tự chốt giao dịch"*).
       - Nếu `modifiable = false`: Banner **VÀNG/CAM** (*"QR Động / Có sẵn nội dung cố định — Giữ nguyên nội dung gốc để tránh lỗi thanh toán"*).
     - Chọn nhanh **Ngân hàng đã nối** (mặc định chọn bank default) + chọn nhanh **Danh mục chi tiêu** (hiển thị ngay cảnh báo nếu danh mục sắp/đã vượt ngân sách).
     - Nút **"Mở app ngân hàng để thanh toán"**: gọi `POST /api/v1/transactions/qr-init`, lưu `pendingTxId` vào `localStorage`, rồi mở Deeplink app ngân hàng.
4. **Hook tự động quay lại web (`src/hooks/useReturnFromBank.ts`):**
   - Lắng nghe `document.addEventListener('visibilitychange')` và `window.addEventListener('focus')` (và kiểm tra ngay khi app mount nếu iOS Safari vừa reload tab).
   - Khi phát hiện có `pendingTxId` trong `localStorage`:
     - Gọi `GET /api/v1/transactions/:id` (nếu `willAutoConfirmBySePay = true`, polling nhẹ 3 lần mỗi 2 giây xem SePay đã chốt `confirmed` chưa).
     - Nếu đã `confirmed` → hiện Toast chúc mừng *"Giao dịch đã được SePay tự động ghi nhận!"* và xóa `localStorage`.
     - Nếu vẫn `pending` → tự động mở **Bottom Sheet / Modal Xác nhận giao dịch**: điền sẵn danh mục, người nhận, ô nhập/sửa **Số tiền thực tế**, nút **"Xác nhận đã chuyển khoản"** (`PATCH .../confirm`) và nút **"Tôi chưa chuyển / Hủy"** (`PATCH .../cancel`).

---

## 4. Tiêu chí hoàn thành (Definition of Done)
- Giao diện đẹp, hiện đại, mượt mà trên cả màn hình iPhone (375px–430px) lẫn Laptop (1280px–1920px).
- Không có lỗi TypeScript hay console error; bundle nhẹ (QR scanner & Recharts được code-split).
- Parser VietQR có unit test (`vitest`) cho cả QR tĩnh, QR động có sẵn mã đơn, và QR không hợp lệ.
