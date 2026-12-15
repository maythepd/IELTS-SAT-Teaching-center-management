# Bộ dữ liệu MINI DEMO

Giải nén vào thư mục gốc của bản Docker đã sửa, cùng cấp docker-compose.yml và thư mục vela-web. Chỉ bổ sung một script seed và các file demo; không đổi code nghiệp vụ.

## Có gì?

| Loại | Dữ liệu |
|---|---|
| Manager | mini.manager@example.test |
| Teacher | mini.teacher@example.test |
| Student 1 | mini.student1@example.test |
| Student 2 | mini.student2@example.test |
| Course | [MINI DEMO] IELTS Foundation; [MINI DEMO] SAT Math |
| Class | MINI-DEMO-IELTS-01: đã bắt đầu, 2.000.000 VND; MINI-DEMO-SAT-01: bắt đầu sau 7 ngày, 1.500.000 VND |
| Schedule | 1 buổi IELTS vừa kết thúc để thử điểm danh; 1 buổi SAT sau 8 ngày để xem lịch |
| Teaching rate | 200.000 VND/giờ, GROUP, cho Teacher demo |
| Student 1 / IELTS | Đã được cấp quyền mẫu để xem lớp và lịch. Đây là fixture, không đại diện tiền thật. |
| Student 1 / SAT | Chờ thanh toán, mã PAYD00D00000001, 1.500.000 VND |
| Student 2 | Có tài khoản nhưng chưa có enrollment; dùng thử Manager tạo request và ghi danh ngoài hệ thống |

Cả bốn tài khoản dùng DEMO_PASSWORD hiện có. Docker Compose mẫu đặt abc@123. Seed không in mật khẩu và không đổi mật khẩu của tài khoản đã tồn tại. Tài khoản demo được ACTIVE, không gửi email thật.

## Nạp vào Docker đang chạy

Từ thư mục gốc có docker-compose.yml, chạy:

```powershell
docker compose cp ./vela-web/backend/scripts/seed-small.ts vela-web:/app/backend/scripts/seed-small.ts
docker compose exec -e NODE_ENV=development vela-web node --env-file=backend/.env backend/scripts/seed-small.ts
```

Lệnh chỉ chạy seed demo trong container. Nếu chưa chạy app, khởi động bằng hướng dẫn Docker trước. Database cần đã chạy cả hai migration của dự án. Nếu báo thiếu DEMO_PASSWORD, đặt biến này cho môi trường demo rồi chạy lại.

Nếu chạy backend trực tiếp từ máy local:

```powershell
cd vela-web/backend
node --env-file=.env scripts/seed-small.ts
```

NODE_ENV phải là development/demo, không phải production. Không chạy bộ này trên dữ liệu vận hành. Seed dùng transaction; lỗi sẽ rollback. Chạy lại không tạo trùng, không reset payment/enrollment đã dùng thử. Nếu email fixture trùng nhưng marker seed không tồn tại, script dừng để không ghi đè.

## Test nhanh

1. Đăng nhập Student 1: xem lớp IELTS và lịch. Trang Ghi danh có SAT đang UNPAID/PENDING_PAYMENT.
2. Đăng nhập Teacher: xem hai lớp được phân công và lịch; ghi nhận buổi IELTS đã kết thúc. Manager có thể duyệt giờ để thử payroll.
3. Đăng nhập Manager: mở Ghi danh → Ghi danh thanh toán ngoài hệ thống → chọn Student 2 và MINI-DEMO-SAT-01 → nhập 1500000 cùng ghi chú DEMO → xác nhận. Chỉ một thao tác gửi form, Student 2 vào lớp ngay nếu hợp lệ.
4. Đăng nhập Student 2: kiểm tra đã có lớp SAT.
5. Test nhánh online bằng webhook giả theo mục dưới; không chuyển tiền thật.

## Webhook giả cho thanh toán online

Chỉ trên app/database demo, điền các biến trong .env cạnh compose:

```dotenv
PAYMENT_BANK_CODE=DEMO
PAYMENT_ACCOUNT_NUMBER=DEMO_ACCOUNT_ONLY
PAYMENT_ACCOUNT_NAME=MINI DEMO - NOT A REAL BANK ACCOUNT
SEPAY_WEBHOOK_API_KEY=mini-demo-local-only
```

Sau đó tạo lại service để nhận biến:

```powershell
docker compose up -d --no-deps vela-web
```

Bốn biến chỉ là dữ liệu giả; account và bank cố ý không phải tài khoản ngân hàng có thể thanh toán. App không thể sinh ảnh VietQR ngân hàng hợp lệ từ chúng. Không dùng cấu hình này cho thu tiền thật. Muốn quét QR chuyển khoản thật phải thay bằng ngân hàng/tài khoản công ty và cấu hình SePay thật.

File payment-demo.http là payload mẫu, mở bằng REST Client trong VS Code rồi Send Request. Hoặc dùng PowerShell, không cần extension:

```powershell
$demoHeaders = @{ Authorization = 'Apikey mini-demo-local-only' }
$demoBody = @{
  id = 'MINI-DEMO-RECEIPT-001'
  transferType = 'in'
  accountNumber = 'DEMO_ACCOUNT_ONLY'
  transferAmount = 1500000
  content = 'PAYD00D00000001'
} | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:4000/api/payments/webhook' -Method Post -ContentType 'application/json' -Headers $demoHeaders -Body $demoBody
```

Student 1 / SAT chuyển từ UNPAID/PENDING_PAYMENT sang PAID/SUCCESS nếu lớp còn đủ điều kiện. Trang thanh toán tự tải lại trạng thái; có thể bấm Kiểm tra trạng thái. Gửi lại cùng id sẽ không xử lý trùng. Đây là event giả gửi vào app local, không phải kết nối SePay/ngân hàng thật.

## QR minh họa

QR-DEMO-ONLY.png chỉ mã hóa JSON có nhãn DEMO, mã PAY, tên lớp và số tiền để xem dữ liệu. Nó không phải VietQR, không tự xác nhận thanh toán và không chuyển tiền. Dùng webhook giả để thử logic xác nhận tiền. QR động ngân hàng của app vẫn được sinh theo tài khoản công ty khi có cấu hình thật.

## Giới hạn kiểm tra

Bộ seed được kiểm tra cú pháp và logic bằng adapter SQL trong bộ nhớ. Chưa nạp/chạy trên SQL Server hoặc Docker thật ở môi trường tạo file. ID thực tế được SQL Server cấp và in ra sau khi seed; không hardcode account_id/student_id/class_id.
