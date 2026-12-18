# Hiệu năng Gọn

## Kết quả đo tại máy phát triển

Mốc ban đầu là `c33e58d`. Dùng Fastify `inject` với PostgreSQL tạm, 60.000 giao dịch, 8 ngân sách danh mục và 6.720 mục tiêu của một tài khoản. Có 120 mục tiêu dài hạn, 600 mốc tháng và 6.000 việc ngày. Mỗi đường dẫn được gọi 13 lần, bỏ hai lần đầu và lấy trung vị của 11 lần sau. Dung lượng phản hồi tính trước khi nén. Các số dưới đây phản ánh một lần chạy đối chiếu và có thể dao động theo tải máy.

| Phép đo | Trước | Sau |
|---|---:|---:|
| Mục tiêu ngày trên điện thoại | 201,85 ms | 2,30 ms |
| Dữ liệu trả về cho màn ngày | 2.487.037 byte | 6.377 byte |
| Danh sách dài hạn khi chưa có đánh giá | 154,59 ms | 12,21 ms |
| Toàn bộ cây qua API cũ | 204,13 ms | 93,69 ms |
| 5 khoản chi gần nhất | 4,73 ms | 3,17 ms |
| Ghi 60 lô, mỗi lô 1.000 giao dịch | 5,10 giây | 1,87 giây |
| JavaScript chính do Vite báo, gzip | 135,23 KB | 107,79 KB |

Đo Tổng quan tháng đã khởi tạo ngân sách, sau khi làm mới cache dữ liệu, cần 3 truy vấn thay vì 5. Tháng chưa khởi tạo cần thêm truy vấn kiểm tra tự gia hạn. Khi còn cache, cả hai bản đều không truy vấn lại. Thời gian lúc chưa có cache dao động khoảng 9–12 ms so với mốc cũ 9,53 ms, chưa thấy cải thiện ổn định về độ trễ. Trong cùng một tiến trình, 16 yêu cầu đồng thời cùng tài khoản và tháng đã khởi tạo dùng chung 3 truy vấn.

Bài đo không tính mạng, trình duyệt, thời gian gọi AI và gửi email. Chưa đo tải thật trên VPS hoặc suy ra sức chịu tải đồng thời của nhiều tài khoản. Khối lượng ghi theo lô chỉ giúp so sánh chi phí ghi trong PostgreSQL. Tài khoản đã lưu đánh giá dài hạn cần đọc thêm các nhánh liên quan để xác minh tiến độ.

## Cách chạy lại trong PowerShell

Chạy từ thư mục gốc khi đã cài các gói của backend và frontend.

```powershell
$env:MEASURE_API = "1"
npm.cmd --prefix backend test -- -t "measures seeded"
Remove-Item Env:MEASURE_API
npm.cmd --prefix frontend run build
```

Đặt thêm `EXPLAIN_READS=1` để in kế hoạch thực thi của các truy vấn đọc trên dữ liệu mẫu. Để tái tạo mốc cũ, dùng cùng bài đo và phần đăng ký bài đo trong `api.test.ts` trên mã nguồn `c33e58d` với `PERF_BASELINE=1`. Biến này chỉ chọn đường dẫn API cũ trong bài thử. Các cờ trên không dùng khi triển khai.

## Những thay đổi cần lưu ý

- `GET /goals?focus=YYYY-MM-DD` và `?focus=YYYY-MM` trả mục tiêu của kỳ, mục tiêu cha để hiển thị tên và tối đa hai lộ trình đang mở cho nút tắt. `?focus=<uuid>` lấy mục tiêu đang mở, cha và các con trực tiếp. Danh sách dài hạn có thêm số mốc tháng hoàn thành. API cũ `GET /goals` vẫn trả toàn bộ lịch sử.
- `GET /transactions?includeTotal=false` bỏ bước đếm và trường `meta`. Phân trang trong Sổ chi tiếp tục dùng mặc định có tổng số dòng.
- Tổng chi theo ngày, tháng và danh mục dùng chung một lượt tổng hợp. Số tiền vào được giữ trong API hiện có nhưng không tham gia chi tiêu. Cache tháng được xóa theo tài khoản khi ghi. Cache vẫn thuộc từng tiến trình, nên khi chạy nhiều bản backend có thể lệch trong thời gian TTL.
- Migration `0009_read_write_performance` thêm chỉ mục tìm mục tiêu con, gỡ ba trigger cập nhật `dashboard_revision` trên giao dịch, ngân sách và danh mục. Cột vẫn còn trong cơ sở dữ liệu. Không có mã ứng dụng hiện tại đọc cột này. Nếu có hệ thống ngoài repo dựa vào bộ đếm, cần kiểm tra riêng.
- Docker tự chạy migration khi backend khởi động. Tạo chỉ mục và thay đổi trigger có thể chặn ghi trong lúc migration chạy. Nên triển khai backend trước frontend vì các tham số truy vấn mới được kiểm tra nghiêm ngặt. Không cần thêm biến môi trường triển khai.
