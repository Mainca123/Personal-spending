# NHIỆM VỤ CHO AI 3 — FRONTEND MỤC TIÊU, VIỆC TỐT/CHƯA TỐT (ĐIỂM & STREAK), WIDGETS & QA

> **Tài liệu bắt buộc đọc trước khi code:**
> - `docs/01-SYSTEM-ARCHITECTURE.md`
> - `docs/03-API-CONTRACTS.md`

## 1. Phạm vi sở hữu file (CHỐNG XUNG ĐỘT)
- **ĐƯỢC PHÉP tạo/sửa (Độc quyền của AI 3):**
  - `frontend/src/features/goals/**` (phải có `GoalsPage.tsx` với `export default function GoalsPage()`).
  - `frontend/src/features/reflections/**` (phải có `ReflectionsPage.tsx` với `export default function ReflectionsPage()`).
  - `frontend/src/features/dashboard/widgets/TodayGoalsWidget.tsx` (`export function TodayGoalsWidget()`).
  - `frontend/src/features/dashboard/widgets/TodayReflectionWidget.tsx` (`export function TodayReflectionWidget()`).
  - `tests/**` (bộ kịch bản kiểm thử tích hợp API & checklist QA toàn hệ thống).
- **TUYỆT ĐỐI KHÔNG sửa:**
  - `backend/**`, `docs/**`, `tasks/**`.
  - `frontend/src/App.tsx`, `frontend/src/lib/**`, `frontend/src/components/**`, `frontend/src/features/dashboard/DashboardPage.tsx`, và các thư mục feature của AI 2.
- **Cách gọi API & UI:**
  - Import `apiClient` từ `../../lib/api` (hoặc `../../../lib/api` trong `widgets/`).
  - Dùng Tailwind CSS v4 + Lucide React + TanStack Query v5 đồng bộ phong cách hiện đại với toàn app (có thể dùng UI primitives từ `../../components/ui/*` khi AI 2 đã tạo, hoặc viết component nội bộ gọn nhẹ trong feature của mình để không bị block).

---

## 2. Yêu cầu thiết kế Adaptive (Mobile vs Laptop)
Mọi màn hình do AI 3 xây dựng phải phân biệt trải nghiệm rõ giữa **Điện thoại (`< 768px`)** và **Laptop (`>= 1024px`)**:
- **Mobile:** Thao tác 1 tay, nút chuyển trạng thái hoàn thành to rõ (`min-h-[44px]`), thêm nhanh bằng Bottom Sheet hoặc thanh input dính gọn, tab chuyển đổi mượt (`Ngày` / `Tháng` / `Dài hạn`).
- **Laptop:** Hiển thị dạng 2–3 cột song song (ví dụ trên trang Mục tiêu có thể xem 3 cột `Mục tiêu ngày` | `Mục tiêu tháng` | `Mục tiêu dài hạn` cùng lúc, hoặc trên trang Việc tốt hiển thị 2 cột `Việc tốt hôm nay (1–5)` | `Điều cần cải thiện (1–2)` kèm bảng lịch sử Streak bên dưới).

---

## 3. Danh sách đầu việc chi tiết

### Phần A: Module Mục tiêu & Công việc (`frontend/src/features/goals/`)
1. **Trang chính `GoalsPage.tsx` (`export default`):**
   - Hỗ trợ đủ 3 cấp mục tiêu theo `docs/03-API-CONTRACTS.md`:
     - **Mục tiêu ngày (`daily`):** có bộ chọn ngày (`< Hôm nay >`, `YYYY-MM-DD`).
     - **Mục tiêu tháng (`monthly`):** có bộ chọn tháng (`< Tháng MM/YYYY >`, `YYYY-MM`), cho phép gắn tùy chọn vào 1 mục tiêu dài hạn (`parentId`).
     - **Mục tiêu dài hạn (`long_term`):** danh sách tầm nhìn dài hạn kèm thanh tiến độ % (nếu có mục tiêu tháng con).
   - **Nút Đã hoàn thành / Chưa hoàn thành rõ ràng & mượt mà:**
     - Mỗi mục tiêu có nút/pill trạng thái 1 chạm chuyển qua lại giữa **Đã hoàn thành** (xanh lá, gạch ngang nhẹ tiêu đề) và **Chưa hoàn thành** (xám/viền nổi).
     - Áp dụng **Optimistic Update** với TanStack Query (`onMutate` cập nhật ngay trên UI trước khi server phản hồi, rollback nếu lỗi) để bấm liên tục không giật lag.
   - **CRUD đầy đủ:** Thêm mới (tiêu đề, ghi chú, mức ưu tiên Cao/Trung bình/Thấp, gắn mục tiêu cha), Sửa, Xóa (có xác nhận), Lọc theo trạng thái (`Tất cả` / `Chưa xong` / `Đã xong`).
   - Thanh tổng kết tiến độ (`Hoàn thành X/Y mục tiêu — Z%`) cho từng cấp.

### Phần B: Module Việc làm tốt & Chưa tốt (`frontend/src/features/reflections/`)
1. **Trang chính `ReflectionsPage.tsx` (`export default`):**
   - **Header Điểm & Chuỗi Streak tạo động lực:**
     - Hiển thị nổi bật: **Tổng điểm tích lũy** (`totalPoints`), **Chuỗi hiện tại** (`currentStreak` ngày kèm icon ngọn lửa 🔥), **Kỷ lục chuỗi dài nhất** (`longestStreak`), và thanh trạng thái ngày hôm nay (`Chưa đạt chuẩn` / `Đã giữ chuỗi ✓` / `Hoàn thiện nhật ký ngày ★`).
     - Cho phép chọn xem các ngày trước đó (`< Hôm nay >`) và hiển thị **Lịch tháng (Calendar Heatmap)** từ `GET /api/v1/reflections/history?month=YYYY-MM` để nhìn trực quan những ngày giữ chuỗi.
   - **Khu vực Việc tốt trong ngày (`type = 'good'`):**
     - Hiển thị rõ bộ đếm **`X / 5 việc tốt`** và chỉ báo mốc tối thiểu **`Tối thiểu 1/ngày để giữ chuỗi`**.
     - Thanh ghi nhanh 1 dòng (nhập → Enter là lưu ngay) kèm hiệu ứng cộng điểm nhẹ (`+10đ`, `+5đ`, hoặc thông báo chúc mừng khi đạt mốc chuỗi 3/7/30 ngày!).
     - Khi đã đạt **5/5 việc tốt**: khóa ô thêm mới và hiện thông báo tích cực (*"Tuyệt vời! Bạn đã ghi đủ 5/5 việc tốt hôm nay."*).
     - Hỗ trợ sửa/xóa từng dòng.
   - **Khu vực Điều chưa tốt / Cần cải thiện (`type = 'bad'`):**
     - Tông màu dịu nhẹ, tích cực (indigo/amber nhẹ, không dùng đỏ gắt gây tiêu cực).
     - Hiển thị rõ bộ đếm **`Y / 2 điều cần cải thiện`** và nhắc nhẹ **`Tối thiểu 1, tối đa 2/ngày để cải thiện bản thân mà vẫn giữ tâm lý tích cực`**.
     - Form ghi gồm: *Điều chưa tốt hôm nay* (bắt buộc) + *Cách cải thiện lần sau* (`improvementPlan`, tùy chọn).
     - Khi đã đạt **2/2 điều**: khóa nút thêm mới kèm lời nhắc tích cực (*"Đủ 2 điều cần cải thiện rồi — hãy tập trung vào việc làm tốt hơn vào ngày mai nhé!"*).

### Phần C: 2 Dashboard Widgets độc lập (`frontend/src/features/dashboard/widgets/`)
1. **`TodayGoalsWidget.tsx` (`export function TodayGoalsWidget()`):**
   - Hiển thị gọn tiến độ mục tiêu hôm nay (`X/Y hoàn thành`), liệt kê tối đa 4 mục tiêu ngày ưu tiên nhất kèm nút toggle hoàn thành nhanh trực tiếp ngay trên Dashboard, và link `"Xem tất cả →"` sang `/goals`.
2. **`TodayReflectionWidget.tsx` (`export function TodayReflectionWidget()`):**
   - Hiển thị nhanh: Chuỗi Streak 🔥, Tổng điểm, tiến độ hôm nay (`Việc tốt: X/5`, `Cải thiện: Y/2`), nút tắt **"+ Ghi nhanh việc tốt"** dẫn sang `/reflections`.

### Phần D: Bộ kiểm thử tích hợp & QA (`tests/`)
1. Tạo `tests/api-smoke-test.mjs` (chạy bằng `node tests/api-smoke-test.mjs` không cần cài thêm thư viện ngoài):
   - Tự động gọi luồng end-to-end tới Backend (`http://localhost:3000`):
     - Đăng ký user test → Login → Lấy danh sách ngân hàng → Nối ngân hàng VietinBank → Tạo ngân sách tháng & danh mục → Tạo khoản chi thủ công → Kiểm tra cảnh báo ngân sách → Test `qr-init` (QR tĩnh & QR động) → Test SePay Webhook (đúng key, sai key, trùng ID) → Test Goals toggle → Test Reflections (thêm 5 việc tốt thành công, việc thứ 6 bị chặn `422`; thêm 2 điều chưa tốt thành công, điều thứ 3 bị chặn `422`; kiểm tra điểm & streak).
2. Tạo `tests/QA-CHECKLIST.md`: Checklist kiểm thử thủ công trên iPhone Safari (PWA + Quét QR + Quay lại web) và Laptop Chrome, kèm hướng dẫn benchmark nhanh 100+ CCU bằng `autocannon`.

---

## 4. Tiêu chí hoàn thành (Definition of Done)
- Export đúng 4 component theo hợp đồng trong `docs/03-API-CONTRACTS.md` (`GoalsPage`, `ReflectionsPage`, `TodayGoalsWidget`, `TodayReflectionWidget`).
- Enforce chặt chẽ giới hạn UI 1–5 việc tốt và 1–2 điều chưa tốt, xử lý lỗi `422` từ backend lịch sự.
- Responsive đẹp mắt trên cả Mobile (`375px`) và Desktop (`1440px`), Optimistic UI mượt không giật lag.
- `tests/api-smoke-test.mjs` chạy kiểm tra trọn bộ luồng API rõ ràng.
