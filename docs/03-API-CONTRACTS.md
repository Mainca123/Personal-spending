# 03. Hợp đồng API & Giao diện Module (API & Integration Contracts)

> **QUY TẮC ĐÓNG BĂNG:** Cả 3 AI **bắt buộc** tuân thủ tuyệt đối tên endpoint, HTTP method, payload JSON, mã lỗi và tên export component dưới đây để ghép nối không xung đột.

## 1. Quy ước chung

- **Base URL:** `/api/v1` (riêng webhook SePay: `/api/webhooks/sepay`).
- **Auth Header:** `Authorization: Bearer <accessToken>`. Refresh token lưu trong cookie `HttpOnly` tên `refresh_token`.
- **Format Response thành công:**
```json
{
  "success": true,
  "data": { ... },
  "meta": { "page": 1, "limit": 20, "total": 100 }
}
```
- **Format Response lỗi:**
```json
{
  "success": false,
  "error": {
    "code": "BUDGET_ALREADY_EXISTS",
    "message": "Ngân sách cho danh mục này trong tháng đã tồn tại."
  }
}
```

---

## 2. Danh sách Endpoints

### 2.1. Auth (`/api/v1/auth`)
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | `{ email, password, fullName }` | `{ accessToken, user }` + Set-Cookie `refresh_token` |
| `POST` | `/auth/login` | `{ email, password }` | `{ accessToken, user }` + Set-Cookie `refresh_token` |
| `POST` | `/auth/refresh` | *(đọc từ cookie `refresh_token`)* | `{ accessToken, user }` + rotate cookie |
| `POST` | `/auth/logout` | *(revoke refresh token)* | `{ ok: true }` |
| `GET` | `/auth/me` | *(Auth)* | `{ id, email, fullName, timezone }` |

### 2.2. Ngân hàng Việt Nam & Ngân hàng đã nối (`/api/v1/banks`)
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/banks/catalog` | *(public/auth, cached)* | `VietnamBank[]` (`code, bin, shortName, fullName, appId, requiresSevqr, supportsSepayOut`) |
| `GET` | `/banks/accounts` | *(Auth)* | `UserBankAccount[]` (kèm thông tin `bank`) |
| `POST` | `/banks/accounts` | `{ bankCode, accountNumber, accountHolder, nickname?, isDefault?, sepayEnabled?, sepayPrefix? }` | `UserBankAccount` |
| `PATCH` | `/banks/accounts/:id` | `{ nickname?, isDefault?, sepayEnabled?, sepayPrefix? }` | `UserBankAccount` |
| `DELETE` | `/banks/accounts/:id` | *(Auth)* | `{ deleted: true }` |

### 2.3. Danh mục chi tiêu (`/api/v1/categories`)
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/categories` | *(Auth)* | `Category[]` |
| `POST` | `/categories` | `{ name, icon, color }` | `Category` |
| `PATCH` | `/categories/:id` | `{ name?, icon?, color? }` | `Category` |
| `DELETE` | `/categories/:id` | *(Auth)* | `{ deleted: true }` |

### 2.4. Ngân sách (`/api/v1/budgets`)
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/budgets?month=YYYY-MM` | `month` mặc định tháng hiện tại | `{ month, overall: BudgetStatus \| null, byCategory: BudgetStatus[] }` |
| `POST` | `/budgets` | `{ month, categoryId: string \| null, amountLimit, warnThreshold? }` | `BudgetStatus` |
| `PATCH` | `/budgets/:id` | `{ amountLimit?, warnThreshold? }` | `BudgetStatus` |
| `DELETE` | `/budgets/:id` | *(Auth)* | `{ deleted: true }` |

**Cấu trúc `BudgetStatus`:**
```ts
export interface BudgetStatus {
  id: string;
  month: string; // 'YYYY-MM'
  categoryId: string | null; // null = ngân sách chung cả tháng
  categoryName?: string;
  categoryColor?: string;
  categoryIcon?: string;
  amountLimit: number;
  spentAmount: number;
  remainingAmount: number; // âm nếu đã vượt
  percentUsed: number;     // vd: 84.5
  warnThreshold: number;   // mặc định 80
  alertLevel: 'safe' | 'warning' | 'exceeded'; // < warnThreshold | >= warnThreshold & < 100 | >= 100
}
```

### 2.5. Khoản chi & Quét QR (`/api/v1/transactions`)
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/transactions` | `?month=YYYY-MM&categoryId=&status=&direction=&search=&page=1&limit=20` | `Transaction[]` + `meta` |
| `POST` | `/transactions` | `{ amount, categoryId, bankAccountId?, direction?, description, transactionDate? }` | `Transaction` (tạo thủ công, `status='confirmed'`) |
| `PATCH` | `/transactions/:id` | `{ amount?, categoryId?, bankAccountId?, description?, transactionDate? }` | `Transaction` |
| `DELETE` | `/transactions/:id` | *(Auth)* | `{ deleted: true }` |
| `POST` | `/transactions/qr-init` | `{ bankAccountId, categoryId, description, qrType: 'static' \| 'dynamic', modifiable: boolean, amount?, originalDescription?, recipientBankBin, recipientAccount, recipientName? }` | `{ transaction: Transaction, finalDescription: string, trackingCode: string \| null, willAutoConfirmBySePay: boolean }` |
| `GET` | `/transactions/:id` | *(dùng polling trạng thái pending sau khi quay lại từ app ngân hàng)* | `Transaction` |
| `PATCH` | `/transactions/:id/confirm` | `{ amount, categoryId?, description?, referenceCode? }` | `Transaction` (`status='confirmed'`) |
| `PATCH` | `/transactions/:id/cancel` | *(hủy giao dịch pending nếu user không chuyển tiền)* | `Transaction` (`status='cancelled'`) |

Ghi chú riêng `description` bắt buộc khi tạo khoản chi QR (1–500 ký tự sau khi bỏ khoảng trắng hai đầu). Chỉ `finalDescription` dùng để chuyển khoản. Sổ chi hiển thị `sepayReference` sau ghi chú khi có mã ngân hàng, cho phép tìm theo cả hai trường và loại giao dịch hủy trước khi phân trang nếu không chỉ định trạng thái.

Nếu nhập mã biên lai thủ công, hệ thống chỉ ghép với một giao dịch duy nhất trùng người dùng, tài khoản, số tiền và mã tham chiếu trong 72 giờ. Không suy đoán mã từ số tiền.

### 2.6. SePay Webhook (`/api/webhooks/sepay`)
- **Method:** `POST /api/webhooks/sepay`
- **Header bắt buộc:** `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>`
- **Payload từ SePay:**
```json
{
  "id": 92705,
  "gateway": "VietinBank",
  "transactionDate": "2026-12-08 22:15:30",
  "accountNumber": "10123456789",
  "code": null,
  "content": "SEVQR CT8A2F tra sua",
  "transferType": "out",
  "description": "SEVQR CT8A2F tra sua",
  "transferAmount": 45000,
  "accumulated": 5000000,
  "referenceCode": "FT26123456789"
}
```
- **Logic xử lý ở AI 1:**
  1. Kiểm tra `Apikey` bằng `crypto.timingSafeEqual`. Sai → `401`.
  2. Kiểm tra idempotency theo `sepay_tx_id = payload.id`. Nếu đã xử lý → trả `200 { "success": true }`.
  3. Nếu `transferType === 'out'`:
     - Tìm mã `CT[A-Z0-9]{4,8}` trong `content` / `description` để khớp với bản ghi `transactions` đang `status = 'pending'`.
     - Nếu khớp → cập nhật `status = 'confirmed'`, `amount = payload.transferAmount`, `sepay_tx_id = payload.id`, `sepay_reference = payload.referenceCode`, `transaction_date = payload.transactionDate`.
     - Nếu không khớp bản ghi `pending` nào nhưng khớp `accountNumber` của 1 `user_bank_accounts` → tự tạo 1 giao dịch `confirmed` mới với `source = 'sepay_webhook'`.
  4. Invalidate LRU cache dashboard của `user_id` tương ứng.
  5. Trả về HTTP `200` với `{ "success": true }`.

### 2.7. Thống kê tổng quan (`/api/v1/stats/overview?month=YYYY-MM`)
Response `data`:
```ts
export interface DashboardStats {
  month: string;
  totalSpent: number;
  totalIncome: number;
  previousMonthSpent: number;
  spentChangePercent: number | null;
  overallBudget: BudgetStatus | null;
  categoryBudgets: BudgetStatus[];
  alertCount: { warning: number; exceeded: number };
  byCategory: Array<{
    categoryId: string | null;
    categoryName: string;
    color: string;
    icon: string;
    total: number;
    percent: number;
  }>;
  dailyTrend: Array<{
    date: string; // 'YYYY-MM-DD'
    total: number;
  }>;
}
```

### 2.8. Mục tiêu & Công việc (`/api/v1/goals`) — `[AI 1 làm BE, AI 3 làm FE]`
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/goals` | `?scope=long_term\|monthly\|daily&periodKey=YYYY-MM\|YYYY-MM-DD` | `Goal[]` |
| `GET` | `/goals/summary` | `?date=YYYY-MM-DD&month=YYYY-MM` | `daily`, `monthly` và `longTerm` có `total`, `completed`, `percent` (tiến độ trung bình). `daily` có thêm `rated` và `missed` |
| `POST` | `/goals` | `{ scope, periodKey?, parentId?, title, note?, priority? }` | `Goal` |
| `PATCH` | `/goals/:id` | `{ title?, note?, priority?, periodKey?, parentId? }` | `Goal` |
| `PATCH` | `/goals/:id/toggle` | `{ completionPercent, incompleteReason? }` hoặc `{ isCompleted: true }` | `Goal` |
| `DELETE` | `/goals/:id` | *(Auth)* | `{ deleted: true }` |

Tiến độ là số nguyên 0–100. Khi cập nhật dưới 100%, cần ghi lý do từ 1 đến 500 ký tự. Chỉ mức 100% tính là đã xong và xóa lý do cũ. Mục tiêu dài hạn vẫn cần đánh giá AI hợp lệ để đạt 100%.

Mục tiêu ngày đã chấm (`rated`) khi đạt 100% hoặc có lý do, kể cả 0%. Chưa chấm khi hết ngày được tính là bỏ lỡ (`missed`), 0% và không đạt. Trạng thái này suy ra từ ngày thực hiện, không cần tác vụ ghi dữ liệu lúc nửa đêm. Email chỉ nhắc mục tiêu hôm nay chưa chấm theo lịch người dùng đã bật.

Mức đánh giá gồm 0% không đạt, 1–49% có hoàn thành, 50–74% hoàn thành khá, 75–99% hoàn thành tốt và 100% hoàn thành xuất sắc.

Khi tạo hoặc đổi liên kết, mục tiêu cha đã đạt 100% hoặc đã chấm 0% kèm lý do sẽ bị từ chối (`400 INVALID_PARENT`). Mục tiêu chưa chấm và mục tiêu đang tiến hành (1–99%) vẫn chọn được. Liên kết đã có được giữ nguyên khi sửa thông tin khác.

Theo múi giờ ứng dụng, có thể tạo trước mục tiêu ngày nhưng chỉ sửa, chấm và xóa trong ngày thực hiện. Không được tạo lùi ngày. Khoản chi và mục tiêu tháng trước tháng liền trước chỉ được đọc (`403 PERIOD_LOCKED`). Nhật ký chỉ ghi được cho hôm nay (`403 JOURNAL_LOCKED`). Mục tiêu dài hạn không gắn kỳ.

Khi gọi `GET /transactions` với `month`, `direction=out` và phân trang có đếm tổng, `meta.dailyTotals` chứa tổng chi đã xác nhận theo ngày YYYY-MM-DD sau lọc và trước phân trang.

### 2.9. Việc tốt & Chưa tốt (`/api/v1/reflections`) — `[AI 1 làm BE, AI 3 làm FE]`
| Method | Endpoint | Body / Query | Response `data` |
| :--- | :--- | :--- | :--- |
| `GET` | `/reflections?date=YYYY-MM-DD` | `date` mặc định hôm nay | `{ date, good: ReflectionItem[], bad: ReflectionItem[], rules: { goodMin: 1, goodMax: 5, badMin: 1, badMax: 2 }, isGoodQualified: boolean, isBadQualified: boolean, isDayComplete: boolean, stats: ReflectionStats }` |
| `GET` | `/reflections/history?month=YYYY-MM` | Lịch sử tháng (calendar heatmap) | `Array<{ date, goodCount, badCount, isQualified, isComplete }>` |
| `POST` | `/reflections` | `{ logDate: 'YYYY-MM-DD', type: 'good' \| 'bad', content, improvementPlan? }` | `{ item: ReflectionItem, pointsEarned: number, streakBonus: number, stats: ReflectionStats }` |
| `PATCH` | `/reflections/:id` | `{ content?, improvementPlan? }` | `ReflectionItem` |
| `DELETE` | `/reflections/:id` | *(Auth — tự tính lại điểm & streak nếu cần)* | `{ deleted: true, stats: ReflectionStats }` |

**Cấu trúc `ReflectionStats`:**
```ts
export interface ReflectionStats {
  totalPoints: number;
  currentStreak: number;
  longestStreak: number;
  lastQualifiedDate: string | null;
}
```

---

## 3. Hợp đồng tích hợp Frontend giữa AI 2 và AI 3

Để AI 2 và AI 3 làm song song **không bao giờ sửa chung file**, hai bên dùng đúng 2 điểm giao tiếp sau:

1. **AI 2 cung cấp sẵn (trong `frontend/src/lib/api.ts`):**
   - Export `apiClient` (Axios hoặc Fetch wrapper) đã tự gắn `Authorization: Bearer <token>`, tự động gọi `/api/v1/auth/refresh` khi gặp `401`, và trả về `response.data`.
   - Export các primitive cơ bản trong `frontend/src/components/ui/`: `Button`, `Card`, `Badge`, `Modal`, `BottomSheet`, `ProgressBar`.
2. **AI 3 export đúng 4 component theo đường dẫn & tên sau (AI 2 chỉ việc lazy-import vào Router & Dashboard):**
   - `frontend/src/features/goals/GoalsPage.tsx` → `export default function GoalsPage()`
   - `frontend/src/features/reflections/ReflectionsPage.tsx` → `export default function ReflectionsPage()`
   - `frontend/src/features/dashboard/widgets/TodayGoalsWidget.tsx` → `export function TodayGoalsWidget()`
   - `frontend/src/features/dashboard/widgets/TodayReflectionWidget.tsx` → `export function TodayReflectionWidget()`

---

## 4. Quy chuẩn Parse VietQR EMVCo TLV (Cho AI 2)

Mã VietQR tuân thủ chuẩn EMVCo (Tag 2 ký tự + Length 2 ký tự + Value):
- **Tag `01` (Point of Initiation Method):**
  - `'11'` → **QR Tĩnh** (tái sử dụng nhiều lần).
  - `'12'` → **QR Động** (mã hóa đơn 1 lần — **KHÔNG được sửa nội dung**).
- **Tag `38` (Consumer Account Information — VietQR Napas):**
  - Bên trong chứa sub-tag `01`:
    - sub-sub-tag `00`: **Bank BIN** (6 chữ số, vd `970415` = VietinBank).
    - sub-sub-tag `01`: **Số tài khoản / số thẻ nhận**.
- **Tag `54` (Transaction Amount):** Số tiền (nếu có sẵn).
- **Tag `59` (Merchant Name):** Tên người/cửa hàng nhận (nếu có).
- **Tag `62` (Additional Data Field Template):**
  - sub-tag `08` (Purpose of Transaction): **Nội dung chuyển khoản gốc**.
- **Quy tắc xác định `modifiable` (có sửa thêm `SEVQR` được không):**
  - `modifiable = (tag01 !== '12') && (!originalDescription || originalDescription.trim() === '')`
  - Nếu `modifiable === false`, giữ nguyên nội dung gốc và gửi số tiền dương. Dùng số tiền có sẵn trong mã hoặc cho nhập tại Gọn.
  - Nếu `modifiable === true`, nhập số tiền trong ứng dụng ngân hàng, bỏ qua tham số `am` trong deeplink.
  - Nếu `modifiable === true` và ngân hàng user chọn có `sepayEnabled === true`: tự động gắn `trackingCode` (vd `SEVQR CTxxxx`).
