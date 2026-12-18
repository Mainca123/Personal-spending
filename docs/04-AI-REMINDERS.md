# Phân tích chi tiêu, mục tiêu và nhắc việc

## Cấu hình máy chủ

Đặt các biến sau trong `.env` ở thư mục gốc khi chạy bằng Docker Compose. Khi chạy Node trực tiếp, thay `host.docker.internal` bằng `127.0.0.1` nếu 9Router ở cùng máy. Trên VPS hoặc Render, dùng địa chỉ 9Router mà backend truy cập được qua mạng riêng hoặc HTTPS. Không dùng địa chỉ localhost của máy cá nhân trên máy chủ từ xa. Chỉ cấu hình bí mật phía backend.

```dotenv
NINE_ROUTER_BASE_URL=http://host.docker.internal:20128/v1
NINE_ROUTER_MODEL=
NINE_ROUTER_API_KEY=
RESEND_API_KEY=
MAIL_FROM=
APP_TIMEZONE=Asia/Ho_Chi_Minh
```

- Chọn đúng mã mô hình hoặc combo trong [9Router](https://github.com/decolua/9router). Máy chủ nối thêm đường dẫn `/chat/completions`. Nếu 9Router yêu cầu xác thực, điền khóa riêng của ứng dụng vào `NINE_ROUTER_API_KEY`. Chưa đặt mô hình thì phân tích AI bị tắt.
- Điền khóa gửi thư của [Resend](https://resend.com/docs/api-reference/emails/send-email) và địa chỉ gửi thuộc tên miền đã xác thực vào `MAIL_FROM`. Ví dụ `Gọn <nhacviec@example.com>` chỉ minh họa định dạng. Địa chỉ đầu tiên trong `FRONTEND_URL` phải mở được ứng dụng.
- Chạy `docker compose up -d --build` để cập nhật cả hai dịch vụ. Nếu chạy Node riêng, chạy `npm run db:migrate` trong `backend` trước khi khởi động bản mới. Migration `0007_coaching` thêm bảng đánh giá và lịch gửi. Tiến trình backend phải hoạt động để chạy lịch. Máy chủ ngủ có thể gửi trễ hoặc bỏ lỡ ngày đó.

## Cách dùng

Mỗi tài khoản có **5 lượt phân tích mới mỗi ngày** dùng chung cho chi tiêu, mục tiêu và góp ý qua email. Lượt được tính theo ngày bắt đầu yêu cầu, đặt lại lúc 0 giờ theo `APP_TIMEZONE` (mặc định giờ Việt Nam). Khi hết lượt, yêu cầu phân tích mới nhận HTTP 429 với mã `AI_DAILY_LIMIT`. Thư nhắc việc vẫn gửi nếu còn việc cần làm.

Migration `0008_ai_usage` lưu số lượt và kết quả gần nhất theo từng tháng chi tiêu hoặc bản tổng hợp email. Đánh giá từng mục tiêu tiếp tục lưu trong `goal_reviews`. Khi dữ liệu chưa đổi, ứng dụng báo `unchanged`, trả lại kết quả trước và số lượt còn lại (`remaining`) mà không gọi AI, kể cả khi hết lượt hoặc đã sang ngày mới. Mỗi tài khoản chỉ chạy một phân tích tại một thời điểm. Lỗi hoặc kết quả bị từ chối không trừ lượt.

**Ngân sách → Phân tích bằng AI** dùng tháng đang chọn. Dữ liệu gồm tổng chi đã xác nhận, chi theo ngày, theo danh mục, ngân sách và tổng chi tháng trước. Không gửi số tài khoản, nội dung giao dịch hay dữ liệu tiền vào. Kết quả gồm một nhận xét, tối đa hai hành động và tối đa một đề xuất hạn mức cả tháng. Người dùng xem và sửa trước khi lưu. AI không tự ghi ngân sách.

**Mục tiêu → Dài hạn** cho phép đánh giá sau khi liên kết mục tiêu tháng với dài hạn và việc ngày với tháng. Có thể ghi kết quả cụ thể vào ghi chú của từng bước. Khi bấm đánh giá, 9Router nhận tên, kỳ, ghi chú và trạng thái các bước. Tránh ghi bí mật vào các trường này. Nút hoàn thành cần tối thiểu một bước con đã xong và kết luận đủ căn cứ của AI. Khi thay đổi nội dung, liên kết hoặc tiến độ trong nhánh, cần đánh giá lại. Nếu chưa có đánh giá hợp lệ, máy chủ từ chối hoàn thành kể cả khi gọi API trực tiếp. Có thể bỏ đánh dấu đã hoàn thành.

**Cài đặt → Nhắc việc qua email** mặc định tắt. Chọn giờ 24h theo múi giờ ứng dụng, chọn tần suất góp ý rồi xác nhận email tài khoản bằng mã 6 chữ số lần đầu. Mã hết hạn sau 10 phút, tối đa 5 lần nhập, gửi lại sau 2 phút. Tắt nhắc và lưu để hủy.

- Hệ thống kiểm tra lịch mỗi 30 giây. Mỗi ngày gửi tối đa một thư nhắc khi còn mục tiêu ngày chưa xong, giao dịch tạo hôm nay đang chờ xác nhận, hoặc thiếu một việc tốt hay một điều cần cải thiện. Không bắt buộc phát sinh khoản chi. Mục tiêu dài hạn đang mở không tự tạo lời nhắc hằng ngày.
- Có thể chọn chỉ nhắc việc, kèm AI hằng ngày, Chủ nhật hoặc cuối tháng. Nếu đã xong hết, bỏ qua cả thư và phân tích định kỳ. Khi cần phân tích, hệ thống gửi số liệu chi tổng hợp, tiêu đề và tiến độ mục tiêu qua 9Router. Không gửi nội dung nhật ký. Nếu AI lỗi vẫn gửi lời nhắc thường.
- Lịch mới đặt sau giờ gửi bắt đầu từ ngày tiếp theo. Nếu gửi thất bại, thử lại sau 5 phút trong cùng ngày với cùng nội dung và [khóa chống trùng](https://resend.com/docs/dashboard/emails/idempotency-keys).

## Kiểm thử

Chạy `npm test` riêng trong `backend` và `frontend`. Bộ kiểm thử API dùng PostgreSQL tạm và mô phỏng 9Router cùng Resend. Để thử giao diện từ thư mục gốc với Chrome đã cài và các gói frontend đã tải, chạy hai lệnh sau.

```sh
npm install --prefix tests/.qa-tools --ignore-scripts playwright-core
node tests/mobile-layout.mjs
```

Kịch bản mở Vite cục bộ ở cổng 5188, dùng dữ liệu mẫu và chặn các yêu cầu ngoài máy. Ảnh 320 px và 390 px nằm trong `tests/.qa-tools/`. Kịch bản kiểm tra cả chiều rộng 360 px và 430 px.
