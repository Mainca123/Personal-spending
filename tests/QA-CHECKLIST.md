# Kiểm thử tích hợp và nghiệm thu giao diện

Ghi phiên bản ứng dụng, hệ điều hành, trình duyệt, múi giờ, ngày chạy và kết quả từng mục. Với ca lỗi, lưu các bước tái hiện, ảnh màn hình và mã HTTP. Dùng tài khoản và dữ liệu riêng cho mỗi lượt kiểm thử.

## Smoke test API

Backend cần có PostgreSQL đã migrate, danh mục ngân hàng đã seed và khóa webhook của môi trường kiểm thử. Từ thư mục gốc, chạy bằng Node.js 22 trở lên.

```powershell
node tests/api-smoke-test.mjs
```

Script mặc định gọi `http://localhost:3000`. Nếu backend chạy ở cổng khác, đặt `$env:SMOKE_BASE_URL` thành origin đó. Script lấy `SEPAY_WEBHOOK_API_KEY` từ môi trường hoặc từ `backend/.env`. Khi backend dùng múi giờ khác `Asia/Ho_Chi_Minh`, đặt `APP_TIMEZONE` trùng với backend.

Mỗi lần chạy tạo một tài khoản QA mới và giữ dữ liệu để đối chiếu. Bảy nhóm kiểm tra phải có dấu ✓ và mã thoát phải bằng 0. Khi thất bại, đọc tên bước và lỗi của phép kiểm tra đầu tiên. Có thể chạy lại trên cùng cơ sở dữ liệu.

## iPhone Safari và PWA

- [ ] Mở qua HTTPS trên Safari ở chiều rộng 375 px, đăng nhập, thêm ứng dụng vào Màn hình chính và mở lại. Kiểm tra vùng an toàn, thanh điều hướng dưới, nút QR, bàn phím và cuộn ngang ở cả hai chế độ.
- [ ] Mở **Mục tiêu**, chuyển lần lượt Ngày, Tháng, Dài hạn. Tạo mục tiêu dài hạn rồi gắn một mục tiêu tháng vào đó. Đổi tháng, tạo mục tiêu con thứ hai. Hoàn thành một mục tiêu con và kiểm tra tiến độ dài hạn đạt 50%.
- [ ] Dùng bộ chọn ngày để tạo mục tiêu hôm qua. Đổi ngày, sửa ghi chú và ưu tiên, thử cả ba bộ lọc, hủy rồi xác nhận xóa. Sheet phải đặt focus ở biểu mẫu, cuộn được khi bàn phím mở và trả focus về nút thêm/sửa khi đóng.
- [ ] Tạo 6 mục tiêu hôm nay có đủ 3 mức ưu tiên rồi mở dashboard. Kiểm tra widget chỉ hiện 4 mục tiêu ưu tiên nhất và tổng kết đếm cả 6. Toggle ở widget, mở “Xem tất cả” và kiểm tra kết quả.
- [ ] Giả lập mạng chậm rồi tắt mạng khi toggle. Kiểm tra trạng thái phản hồi ngay, hoàn tác đúng dòng khi lỗi và có thể thử lại. Toggle hai mục tiêu khác nhau liên tiếp. Tải lại và đối chiếu kết quả.
- [ ] Trong nhật ký trống, nhấn Enter để ghi việc tốt đầu tiên. Kiểm tra +10 điểm, chuỗi 1 ngày và trạng thái giữ chuỗi. Bốn việc tiếp theo mỗi việc +5 điểm. Ở 5/5, ô thêm khóa và vẫn sửa/xóa được từng dòng.
- [ ] Thêm điều cần cải thiện khi bỏ trống kế hoạch, rồi thêm điều thứ hai có kế hoạch. Lần hoàn thiện đầu cộng thêm 5 điểm. Ở 2/2, đọc lời nhắc, sửa/xóa một dòng rồi thêm lại. Kiểm tra tổng điểm sau khi tải lại.
- [ ] Mở cùng ngày trong hai tab, ghi đến giới hạn ở tab thứ nhất, gửi từ tab còn dữ liệu cũ. Kiểm tra phản hồi 422 hiển thị nhẹ nhàng, giữ nội dung nhập và cập nhật lại bộ đếm.
- [ ] Ghi vào các ngày liên tiếp trong bộ dữ liệu thử. Kiểm tra thưởng ở ngày 3, 7, 30 lần lượt +15, +40, +150 điểm. Bỏ trống một ngày, kiểm tra chuỗi hiện tại và kỷ lục. Chọn ô lịch để xem lại ngày tương ứng, đổi tháng và đối chiếu màu với trạng thái ngày.
- [ ] Mở camera từ nút QR, lần lượt cho phép và từ chối quyền camera. Quét QR tĩnh bằng tài khoản thử đã bật SePay. Kiểm tra người nhận, danh mục, cảnh báo ngân sách và mã SEVQR trước khi mở app ngân hàng.
- [ ] Gửi webhook thử trong khi web ở nền. Quay lại đúng tab/PWA và xác minh giao dịch đã xác nhận, số tiền khớp webhook. Chuyển app và trở về thêm lần nữa, kiểm tra số giao dịch giữ nguyên.
- [ ] Quét QR động có mã đơn và QR tĩnh có nội dung cố định. Kiểm tra nội dung nguyên vẹn ở màn hình xem trước, nút sao chép và deeplink. Quay lại khi giao dịch còn pending, sửa số tiền và xác nhận. Lặp lại với một giao dịch mới và chọn hủy.
- [ ] Đăng xuất rồi đăng nhập bằng tài khoản QA thứ hai. Đối chiếu mục tiêu, điểm và lịch sử với dữ liệu của tài khoản đang mở.

## Laptop Chrome

- [ ] Ở 1440 px, kiểm tra sidebar, ba cột mục tiêu, hai cột nhật ký và lịch tháng bên dưới. Thu cửa sổ qua 1024 px, 768 px, 375 px. Kiểm tra nhãn dài, xuống dòng và các nút không bị che.
- [ ] Dùng Tab, Shift+Tab, Enter, Escape để tạo/sửa mục tiêu và hủy hộp thoại. Kiểm tra thứ tự focus, tên nút sửa/xóa và trạng thái hoàn thành khi dùng trình đọc màn hình.
- [ ] Mở dashboard, đối chiếu cả hai widget với trang chi tiết. Tạo/sửa/xóa ở ngày khác rồi quay lại hôm nay. Kiểm tra bộ đếm, tháng đang xem và dữ liệu khi tải lại.
- [ ] Thử đăng ký, đăng nhập, làm mới phiên, thêm ngân hàng và danh mục. Với hạn mức 100.000đ và ngưỡng 80%, lần lượt kiểm tra 79.999đ, 80.000đ, 100.000đ và số tiền vượt trên dashboard, trang ngân sách và form QR.
- [ ] Thử tải ảnh QR tĩnh/động, ảnh không đọc được và webcam. Đối chiếu giao dịch thủ công, giao dịch SePay và giao dịch pending/cancelled trong bảng lọc. Chỉ giao dịch confirmed được tính vào tổng chi.
- [ ] Tải lại khi mất mạng, sau đó kết nối lại. Kiểm tra thông báo lỗi, nút thử lại, trạng thái danh sách rỗng và khả năng tiếp tục nhập liệu.

## Benchmark nhanh với autocannon

Dùng máy phát tải riêng và backend thử nghiệm có cấu hình CPU/RAM giống môi trường đích. Đo endpoint danh mục ngân hàng và thống kê tháng riêng để phân biệt đường đọc cache và đường tổng hợp. Lấy access token còn hiệu lực từ tài khoản có dữ liệu và đặt trong biến môi trường `QA_ACCESS_TOKEN`. Điền origin và tháng có dữ liệu.

```powershell
$apiOrigin = 'http://localhost:3000'
$qaMonth = Get-Date -Format yyyy-MM
npx --yes autocannon -c 110 -p 1 -d 15 "$apiOrigin/api/v1/banks/catalog"
npx --yes autocannon -c 110 -p 1 -d 60 -l -H "Authorization: Bearer $env:QA_ACCESS_TOKEN" "$apiOrigin/api/v1/stats/overview?month=$qaMonth"
```

110 kết nối đồng thời với một token dùng chung phù hợp để đo tải HTTP. Trên instance benchmark, đặt hạn mức request của tài khoản/IP đủ cao cho phép đo này. Để đo theo 110 người dùng độc lập với rate limit thực, dùng một token riêng cho mỗi kết nối và duy trì tốc độ mỗi tài khoản dưới hạn mức đã cấu hình.

Ghi số request/giây, độ trễ trung bình, p50/p99, non-2xx, timeout, CPU, RSS và số kết nối PostgreSQL. Chạy ít nhất ba lượt trên cùng bộ dữ liệu, ghi rõ lượt cache lạnh/ấm. Đối chiếu mục tiêu trung bình dưới 80 ms, không có lỗi hoặc timeout và pool tối đa 15 kết nối. Nếu gặp 429, ghi nhận đó là kết quả của rate limit và chạy lại phép đo năng lực với cấu hình benchmark đã ghi rõ.

