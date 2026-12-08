# Quản Lý Chi Tiêu & Phát Triển Bản Thân (Personal Finance & Habit OS)

Hệ thống web quản lý chi tiêu cá nhân thông minh (tích hợp quét VietQR Hybrid + SePay Webhook), kết hợp quản lý mục tiêu (dài hạn / tháng / ngày) và nhật ký rèn luyện bản thân (việc tốt & điều cần cải thiện có tích điểm và chuỗi streak).

Thiết kế tối ưu cho **server cấu hình nhỏ (512MB–1GB RAM, 1 vCPU)** nhưng vẫn chịu tải mượt mà **100+ người dùng đồng thời (CCU)**, dễ mở rộng và tối ưu giao diện riêng biệt cho **Điện thoại (iOS/Android PWA)** và **Laptop/Desktop**.

---

## Cấu trúc tài liệu thiết kế & giao việc cho 3 AI

| File | Mục đích | Ai cần đọc? |
| :--- | :--- | :--- |
| [docs/01-SYSTEM-ARCHITECTURE.md](docs/01-SYSTEM-ARCHITECTURE.md) | Kiến trúc tổng thể, Tech Stack, UI Adaptive (Mobile/Desktop), Bảo mật, Tối ưu hiệu năng 100+ CCU, Luồng Quét QR Hybrid | Cả 3 AI |
| [docs/02-DATABASE-SCHEMA.md](docs/02-DATABASE-SCHEMA.md) | Thiết kế CSDL PostgreSQL, ERD, Indexes, Constraints, Seed Data | AI 1 (chính), AI 2 & AI 3 (tham khảo) |
| [docs/03-API-CONTRACTS.md](docs/03-API-CONTRACTS.md) | Hợp đồng API RESTful, JSON Payload, TypeScript DTO, SePay Webhook, VietQR Parser Spec | Cả 3 AI (**Đóng băng — không tự ý sửa**) |
| [tasks/AI-1-BACKEND.md](tasks/AI-1-BACKEND.md) | Bản giao việc chi tiết cho **AI 1 (Backend, DB, Security, SePay Webhook)** | AI 1 |
| [tasks/AI-2-FRONTEND-CORE-EXPENSE-QR.md](tasks/AI-2-FRONTEND-CORE-EXPENSE-QR.md) | Bản giao việc chi tiết cho **AI 2 (Frontend Core, Adaptive UI, Chi tiêu, Ngân sách, Ngân hàng, Quét QR)** | AI 2 |
| [tasks/AI-3-FRONTEND-GOALS-REFLECTIONS-QA.md](tasks/AI-3-FRONTEND-GOALS-REFLECTIONS-QA.md) | Bản giao việc chi tiết cho **AI 3 (Mục tiêu, Việc tốt/Chưa tốt, Tích điểm & Streak, Widgets, QA)** | AI 3 |

---

## Nguyên tắc chống xung đột khi 3 AI chạy song song

1. **Contract-First (Đóng băng hợp đồng):** Mọi endpoint, tên trường JSON, mã lỗi và tên export component đã được chốt cứng trong `docs/03-API-CONTRACTS.md`. Không AI nào tự ý đổi tên trường hay cấu trúc response.
2. **Sở hữu thư mục độc quyền (Strict File Ownership):**
   - **AI 1:** Chỉ tạo và sửa file trong `backend/**`.
   - **AI 2:** Sở hữu khung `frontend/` (`package.json`, `vite.config.ts`, `src/App.tsx`, `src/lib/**`, `src/components/**`, `src/features/auth/**`, `src/features/dashboard/**`, `src/features/expenses/**`, `src/features/budgets/**`, `src/features/banks/**`, `src/features/qr-scanner/**`).
   - **AI 3:** Chỉ tạo và sửa file trong `frontend/src/features/goals/**`, `frontend/src/features/reflections/**`, `frontend/src/features/dashboard/widgets/**`, và `tests/**`.
3. **Thứ tự khởi chạy khuyến nghị:**
   - Có thể mở **AI 1, AI 2, AI 3 cùng lúc**.
   - AI 2 nên tạo xong khung `frontend/package.json` + `src/lib/api.ts` + `src/components/ui/**` trong 5 phút đầu (hoặc AI 3 viết thuần TypeScript/Tailwind theo đúng interface trong `docs/03-API-CONTRACTS.md` rồi chạy `npm run build` kiểm tra sau khi AI 2 xong khung).

---

## Cách giao việc nhanh cho từng AI

Khi mở 3 phiên AI cùng trỏ vào thư mục `d:\DuAn\QuanLyChiTieu`, chỉ cần nhắn lần lượt:

- **Cho AI 1:**
  > Hãy đọc kỹ `docs/01-SYSTEM-ARCHITECTURE.md`, `docs/02-DATABASE-SCHEMA.md`, `docs/03-API-CONTRACTS.md` và thực hiện toàn bộ nhiệm vụ trong `tasks/AI-1-BACKEND.md`. Tuyệt đối không sửa file ngoài phạm vi `backend/`.
- **Cho AI 2:**
  > Hãy đọc kỹ `docs/01-SYSTEM-ARCHITECTURE.md`, `docs/03-API-CONTRACTS.md` và thực hiện toàn bộ nhiệm vụ trong `tasks/AI-2-FRONTEND-CORE-EXPENSE-QR.md`. Tuyệt đối không sửa file trong `backend/`, `frontend/src/features/goals/`, `frontend/src/features/reflections/` và `frontend/src/features/dashboard/widgets/`.
- **Cho AI 3:**
  > Hãy đọc kỹ `docs/01-SYSTEM-ARCHITECTURE.md`, `docs/03-API-CONTRACTS.md` và thực hiện toàn bộ nhiệm vụ trong `tasks/AI-3-FRONTEND-GOALS-REFLECTIONS-QA.md`. Tuyệt đối chỉ tạo/sửa file trong `frontend/src/features/goals/`, `frontend/src/features/reflections/`, `frontend/src/features/dashboard/widgets/` và `tests/`.
