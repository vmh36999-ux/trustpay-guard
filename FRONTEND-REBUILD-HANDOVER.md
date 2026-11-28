# TrustPay Guard — Frontend Rebuild Handover

Ngày thực hiện: 28/11/2026

## Phạm vi đã triển khai

- Thay layout giới hạn chiều rộng toàn ứng dụng bằng shell responsive; layout gốc là nơi duy nhất định nghĩa landmark `<main>`.
- Thêm điều hướng chung tới Kiểm tra tin nhắn, Kiểm tra bill, Tra cứu, Người thân, Thống kê và Tài khoản.
- Chuyển `/` thành trang trung tâm chức năng; `/scan` là luồng scan chính và dùng bộ mẫu từ `samples/messages.json`.
- Chuẩn hóa token giao diện: xanh ngân hàng, nền sáng, bề mặt, chữ, viền, trạng thái rủi ro, nút, input, card, focus-visible và reduced motion.
- Bổ sung PageHeader dùng chung; nâng tính rõ ràng của các trang Scan, Bill, Lookup, Family và Login.
- Gắn label với các trường nhập ở Lookup, Family và Login; làm input tải ảnh có thể nhận focus bàn phím và có trạng thái đọc màn hình.
- Bổ sung dọn dẹp URL preview ở Bill và xóa kết quả cũ khi người dùng thay nội dung tra cứu / ảnh bill.
- Chuẩn hóa trình bày RiskBadge; giảm vùng `aria-live` quá lớn trong ResultCard.
- Mở rộng Dashboard để hiển thị bảng dữ liệu tương đương biểu đồ; sửa nested main.
- Chuyển các wrapper `<main>` bên trong Family token và Admin thành phần tử nội dung thông thường.

## API và nghiệp vụ được giữ nguyên

Không có file `app/api/**` nào bị chỉnh sửa. Các endpoint/payload đang được frontend sử dụng vẫn được giữ nguyên:

- Scan: `POST /api/scan` với `text` và/hoặc `imageBase64`.
- Bill: `POST /api/bill` với `imageBase64`.
- Lookup: `POST /api/lookup` với `type`, `value`.
- Report: `POST /api/report` với `type`, `value`, `scam_type`, kèm `authHeader()`.
- Family: `POST /api/family` với `summary`, `risk_level`, `reasons`, `context`.
- Family response: GET/POST `/api/family/[token]`, bao gồm `decision`, `note`, `verification_method`, `verification_checks`.
- Admin: GET `/api/admin/stats?days=7|30`, kèm `authHeader()`.
- Login/register/logout vẫn dùng Supabase Auth browser client.

Không thay đổi schema Supabase, AI pipeline, rate limit, privacy behavior phía server hoặc business rules.

## Kiểm tra đã thực hiện

| Kiểm tra | Kết quả |
|---|---|
| Archive integrity / đường dẫn | PASS — 140 mục ban đầu, không trùng path sau chuẩn hóa, không có path traversal |
| TS/TSX syntax parse | PASS — 80 file, 0 syntax diagnostics |
| CSS parse | PASS |
| Single `<main>` landmark | PASS — chỉ còn landmark ở `app/layout.tsx` |
| API route files changed | PASS — không có file API nào thay đổi |
| Source-level API contract assertions | PASS — 9/9 kiểm tra |
| Vitest | NOT RUN — dependencies không cài được trong môi trường này |
| Typecheck đầy đủ | BLOCKED — thiếu @types/react/@types/node và các type packages do `npm ci` timeout |
| Next lint / production build | NOT RUN — Next.js dependencies không được cài đầy đủ |

## Hạn chế còn lại

- Chưa thể chạy Vitest, TypeScript typecheck đầy đủ, Next lint hoặc `next build` trong workspace hiện tại vì registry dependency không tải được và npm cache offline thiếu gói `zod`.
- Chưa kiểm tra bằng browser thật: mobile capture/share, VoiceOver/TalkBack, zoom 200%, kiểm thử keyboard toàn flow, đo Lighthouse/Core Web Vitals.
- Kết quả syntax parse không thay thế typecheck hoặc production build.

## Lệnh kiểm tra trên máy dự án Windows

Chạy trong thư mục `D:\SE194498\trustpay-guard` sau khi áp dụng source:

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

Nếu npm chưa có trong PATH, dùng đường dẫn `npm.cmd` đang cài trên máy.
