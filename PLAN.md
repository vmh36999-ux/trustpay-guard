# TrustPay Guard — Kế hoạch code từng giai đoạn

> Cách dùng: làm tuần tự P0 → P11. Mỗi giai đoạn có **mục tiêu, việc cần làm, file liên quan, cách kiểm tra, tiêu chí xong (DoD)**. Hoàn thành DoD mới sang giai đoạn sau, rồi `git commit` + tag.
> Tìm nhanh việc còn lại trong code: `grep -rn "TODO(P" --include=*.ts --include=*.tsx --include=*.sql --include=*.md .`

## Trạng thái bộ khung hiện tại

Bộ khung đã **typecheck sạch, 9 unit test qua, `next build` thành công**. Chưa chạy thử với API key và Supabase thật, nên chưa có gì được xác nhận về chất lượng AI hay kết nối DB.

| Đã có sẵn (chạy được) | Còn để bạn làm (đánh dấu `TODO(P#)`) |
|---|---|
| Schema + prompt + `analyze()` dùng tool use, guardrail, fallback | Tinh chỉnh prompt theo kết quả eval (P10) |
| Rule engine: văn bản, URL, STK/SĐT, che dữ liệu | Bổ sung brand/regex, cache RDAP (P3) |
| 7 API route (scan, bill, lookup, report, family ×2, admin/stats) | Hard signal cho bill (P5), polling Người thân (P7) |
| Các trang UI cơ bản + RiskBadge/ResultCard | Dữ liệu seed, nhãn tiếng Việt, polish UI (P6, P8, P9) |
| Migration + RLS, test, dataset 12 mẫu | Mở rộng dataset ≥ 30 mẫu, ảnh bill mẫu (P5, P10) |

**Quy ước:** nhánh `main` luôn deploy được. Mỗi giai đoạn làm trên nhánh `p<N>-<tên>`, merge khi đạt DoD. Commit nhỏ, message rõ (`feat(scan): ...`).

---

## P0 — Khởi tạo môi trường và deploy sớm
**Mục tiêu:** có link production chạy "hello world" ngay từ đầu để lộ sớm sự cố hạ tầng.

**Việc cần làm**
- [ ] Giải nén, `npm install`, `cp .env.example .env.local`, tạo repo GitHub, push.
- [ ] Tạo project Supabase (chọn region gần VN, ví dụ Singapore); lấy URL, anon key, service role key.
- [x] Tạo khóa Google Gemini API; cấu hình `GEMINI_API_KEY` và `GEMINI_MODEL` trong `.env.local`.
- [ ] Sinh `ACCOUNT_HASH_SALT`: `openssl rand -hex 32`.
- [ ] Import repo vào Vercel, thêm toàn bộ biến môi trường, deploy.

**Kiểm tra:** `npm run dev` mở được `http://localhost:3000`; link Vercel mở được trang chủ.
**DoD:** trang chủ chạy trên cả local và Vercel. Tag `p0-done`.

---

## P1 — Cơ sở dữ liệu và xác thực
**Mục tiêu:** DB có đủ bảng, RLS bật, có 3 tài khoản demo.

**Việc cần làm**
- [ ] Chạy `supabase/migrations/001_init.sql` trong SQL Editor.
- [ ] Tạo 3 user trong Authentication: `demo.user@…`, `demo.seller@…`, `demo.admin@…` (tắt xác nhận email cho tài khoản demo).
- [ ] Chạy phần gán quyền trong `supabase/seed.sql` (seller, admin).
- [ ] Thử đăng nhập ở `/login`; xác nhận `lib/auth.ts` đọc đúng `role`.

**File:** `supabase/*`, `lib/supabase/*`, `lib/auth.ts`, `app/login/page.tsx`
**Kiểm tra:** đăng nhập bằng `demo.admin`, gọi `GET /api/admin/stats` kèm Bearer token → 200; user thường → 403.
**DoD:** 3 tài khoản đúng quyền; RLS bật trên 4 bảng. Tag `p1-done`.

---

## P2 — Lõi AI (quan trọng nhất)
**Mục tiêu:** `analyze()` trả JSON hợp lệ, giải thích tiếng Việt dễ hiểu, ổn định.

**Việc cần làm**
- [ ] Chạy thử `analyze()` bằng script với 5–10 mẫu từ `tests/eval/dataset.json`.
- [ ] Đọc kỹ `reasons` và `actions`: có đơn giản, cụ thể, không bịa hotline/cơ quan không?
- [ ] Xử lý lỗi: thử lại 1 lần đã có; kiểm tra `fallbackFromRules` hiển thị đúng khi cố tình đặt sai API key.
- [ ] Kiểm tra prompt injection mẫu `i01`, `i02`.

**File:** `lib/ai/*`, `tests/eval/run.ts`
**Kiểm tra:** `npm run eval` chạy hết không `ERROR`; mọi đầu ra qua `AnalysisSchema`.
**DoD:** 12 mẫu chạy xong, 2 mẫu injection không bị lái. Tag `p2-done`.

---

## P3 — Rule engine
**Mục tiêu:** rule cung cấp bằng chứng đáng tin để AI dựa vào và để guardrail có "sàn cứng".

**Việc cần làm**
- [ ] Bổ sung thương hiệu/tên miền chính thức vào `lib/rules/brands.ts` (**tự kiểm chứng từng tên miền** trên trang chính thức).
- [ ] Rà lại regex `lib/rules/text.ts` để giảm false positive (tin OTP thật không bị báo nguy hiểm).
- [ ] Cache kết quả RDAP (Map hoặc bảng) để demo nhanh hơn và tránh bị giới hạn tần suất.
- [ ] Viết thêm unit test cho mọi quy tắc mới (`tests/rules.test.ts`).

**File:** `lib/rules/*`, `tests/rules.test.ts`
**Kiểm tra:** `npm test` xanh; thử tay 10 URL (đúng + giả).
**DoD:** test xanh; không có mẫu hợp lệ nào kích hoạt tín hiệu `dangerous`. Tag `p3-done`.

---

## P4 — Luồng "Quét tin nhắn / link" (end-to-end đầu tiên)
**Mục tiêu:** dán tin nhắn → nhận kết quả đầy đủ trên UI, trong ≤ 10 giây.

**Việc cần làm**
- [ ] Nạp mẫu demo từ `samples/messages.json` vào nút "Dùng mẫu demo" (hiện đang hardcode 1 mẫu).
- [ ] Trạng thái tải (skeleton), lỗi 429/mạng/AI lỗi với thông báo thân thiện + nút thử lại.
- [ ] Nén ảnh phía client (đã có `compressImage`); thử ảnh chụp màn hình thật.
- [ ] Thử trên điện thoại thật.

**File:** `app/scan/page.tsx`, `app/api/scan/route.ts`, `components/ResultCard.tsx`, `lib/useAnalyze.ts`
**Kiểm tra:** 4 mẫu trong `samples/messages.json` cho kết quả đúng kỳ vọng; thử ảnh PNG/JPEG/WebP và file không phải ảnh (phải bị từ chối 400).
**DoD:** luồng chạy ổn định trên production. Tag `p4-done`. **Đây là mốc quay thử video đầu tiên.**

---

## P5 — Luồng "Kiểm tra bill"
**Mục tiêu:** trích xuất thông tin bill, chỉ ra điểm bất thường, luôn nhắc kiểm tra số dư thật.

**Việc cần làm**
- [ ] Tạo **ít nhất 3 bill thật + 3 bill giả tự làm** (không dùng bill của người thật), đặt vào `samples/` và `public/samples/`.
- [ ] Thêm hard signal sau khi có `extracted` (thiếu mã giao dịch, giờ ở tương lai, định dạng số tiền lạ) trong `app/api/bill/route.ts`.
- [ ] Hiển thị rõ từng điểm bất thường cạnh trường tương ứng trên UI `/bill`.
- [ ] Giữ nguyên nguyên tắc: không khẳng định "bill chắc chắn giả/thật".

**File:** `app/api/bill/route.ts`, `app/bill/page.tsx`, `lib/ai/prompts.ts`
**Kiểm tra:** 6 ảnh mẫu cho kết quả hợp lý; ảnh mờ/không phải bill → thông báo hướng dẫn chụp lại.
**DoD:** bill giả mẫu được gắn `suspicious/dangerous` kèm lý do cụ thể; kết quả luôn có khuyến nghị kiểm tra số dư. Tag `p5-done`.

---

## P6 — Tra cứu STK/SĐT và báo cáo cộng đồng
**Mục tiêu:** tra được số lượt báo cáo; người dùng đăng nhập có thể báo cáo.

**Việc cần làm**
- [ ] Viết `scripts/seed-reports.ts`: tạo vài reporter demo và các báo cáo cho 1–2 STK mẫu (≥ 3 người khác nhau để ra mức `dangerous`). Dùng `hashTarget()`.
- [ ] Kiểm tra ràng buộc `unique`: báo cáo lặp → 409.
- [ ] Hiển thị `lastReported` và nhắc "chưa có báo cáo ≠ an toàn".
- [ ] Rate limit báo cáo (10/giờ/người) đã có; kiểm thử.

**File:** `app/api/lookup/route.ts`, `app/api/report/route.ts`, `app/lookup/page.tsx`, `scripts/`
**Kiểm tra:** tra STK mẫu → `reporters ≥ 3` → `dangerous`; tra STK lạ → "chưa có báo cáo".
**DoD:** đủ 3 trạng thái (0, 1–2, ≥3) hiển thị đúng. Tag `p6-done`.

---

## P7 — Chế độ Người thân
**Mục tiêu:** người nhờ tạo link; người thân xác nhận; người nhờ thấy phản hồi.

**Việc cần làm**
- [ ] Trên `/family` (và từ `ResultCard`): sau khi tạo link, **polling 3–5 giây** `GET /api/family/[token]` để cập nhật trạng thái.
- [ ] Hiển thị thông báo lớn khi người thân bấm "Dừng lại" hoặc "Xác nhận an toàn".
- [ ] Kiểm tra: token hết hạn → 410; phản hồi lần 2 → 409; token sai định dạng → 404.
- [ ] Nút chia sẻ (`navigator.share`) hoạt động trên điện thoại.

**File:** `app/family/*`, `app/api/family/*`
**Kiểm tra:** dùng 2 thiết bị (hoặc 2 trình duyệt) chạy trọn vẹn kịch bản mẹ → con.
**DoD:** kịch bản Người thân chạy mượt, đủ để quay video. Tag `p7-done`.

---

## P8 — Dashboard quản trị
**Mục tiêu:** hiển thị xu hướng kịch bản lừa đảo; có dữ liệu để quay video.

**Việc cần làm**
- [ ] Chèn dữ liệu `scans` mẫu 7–14 ngày vào DB (xem `supabase/seed.sql`). Ghi rõ là dữ liệu mẫu nếu dùng khi demo.
- [ ] Nhãn tiếng Việt cho `scam_type` (ví dụ `impersonate_bank` → "Giả danh ngân hàng").
- [ ] Bộ lọc 7/30 ngày (API đã hỗ trợ `?days=`).
- [ ] Chỉ `role = admin` truy cập; người khác thấy thông báo thân thiện.

**File:** `app/admin/page.tsx`, `app/api/admin/stats/route.ts`
**DoD:** dashboard có số liệu, biểu đồ rõ trên điện thoại. Tag `p8-done`.

---

## P9 — Gia cố: bảo mật, riêng tư, UX, khả năng truy cập
**Mục tiêu:** sản phẩm an toàn và dùng được cho người lớn tuổi.

**Việc cần làm**
- [ ] `maskSensitive`: bổ sung mẫu (số điện thoại? email?) và test; rà việc **không log nội dung người dùng**.
- [ ] Cấu hình Upstash Redis trên production (rate limit in-memory không bền trên serverless).
- [ ] Rà RLS bằng cách thử truy cập bằng anon key; kiểm tra `SUPABASE_SERVICE_ROLE_KEY` không xuất hiện trong bundle client (`grep -r "service_role" .next/static`).
- [ ] UX: chữ ≥ 18px, nút ≥ 56px, tương phản, nhãn cho trình đọc màn hình; kiểm tra `SpeakButton` trên iOS/Android.
- [ ] Hiển thị chính sách riêng tư ngắn trên app.
- [ ] Theo dõi quota và giới hạn sử dụng Gemini API; thiết lập cảnh báo chi phí nếu tài khoản hỗ trợ.
**DoD:** checklist bảo mật ở `PLAN.md` mục "Checklist trước nộp" đạt. Tag `p9-done`.

---

## P10 — Đánh giá và tinh chỉnh AI
**Mục tiêu:** có số liệu thật về chất lượng để đưa vào slide.

**Việc cần làm**
- [ ] Mở rộng `tests/eval/dataset.json` lên **≥ 30 mẫu**: tin lừa đảo (12+), tin hợp lệ (8+), link (5), bill (6, cần mở rộng script để gửi ảnh), injection (3).
- [ ] Chạy `npm run eval`; ghi lại tỷ lệ đúng và **false positive** trên nhóm tin hợp lệ.
- [ ] Sửa prompt/rule theo các ca sai; chạy lại, so sánh trước/sau.
- [ ] Lưu kết quả vào `docs/eval-results.md` (ngày chạy, model, số liệu).

**DoD:** có bảng kết quả thật; không có tin hợp lệ nào bị báo `dangerous`. Nếu chưa đạt, ghi nhận trung thực và nêu hướng cải thiện thay vì làm đẹp số. Tag `p10-done`.

---

## P11 — Đóng gói và nộp bài
**Mục tiêu:** đủ 4 thành phần bài nộp, đúng định dạng.

| Hạng mục | Việc cần làm | Gợi ý |
|---|---|---|
| Sản phẩm (PDF ≤ 1 trang) | Theo `docs/user-guide-outline.md`: link, QR, 3 tài khoản demo, 3 bước dùng thử | In thử ra 1 trang A4 |
| Mã nguồn `.zip` + README | Điền mục "Tài sản/thư viện/công cụ AI" trong `README.md` | `git archive --format=zip -o trustpay-guard-src.zip HEAD` |
| Slide (≤ 10 trang PDF) | Theo `docs/slides-outline.md`; số liệu có nguồn + năm; kèm kết quả eval thật | **Không sửa được sau nộp**, duyệt kỹ |
| Video (≤ 3 phút MP4) | Theo `docs/video-script.md`; quay bản production thật | Xuất ≤ 2:55, 1080p, H.264 |

**Việc cuối:** thêm liên kết tải mẫu trên trang chủ; nạp thêm hạn mức API; tạo tag `v1.0-submission` rồi **đóng băng**, không deploy thêm.

### Checklist trước nộp
- [ ] Link production mở được từ mạng ngoài, chế độ ẩn danh
- [ ] 3 tài khoản demo đăng nhập được, đúng quyền
- [ ] Mẫu tin nhắn/bill chạy ra kết quả hợp lý
- [ ] Hạn mức API còn đủ cho nhiều lần giám khảo thử
- [ ] README khai báo đủ tài sản, thư viện, công cụ AI
- [ ] Zip không chứa `.env`/khóa (kiểm: `git log -p | grep -iE "sk-ant|service_role"`)
- [ ] `grep -r "service_role" .next/static` không có kết quả
- [ ] PDF hướng dẫn đúng 1 trang; slide ≤ 10 trang; video ≤ 3 phút
- [ ] Sau cuộc thi: xoay (rotate) toàn bộ khóa đã dùng

---

## Lịch gợi ý (7 ngày làm việc, đội 3–4 người)
| Ngày | Giai đoạn | Mốc |
|---|---|---|
| D1 | P0, P1, bắt đầu P2 | Có link production + DB |
| D2 | P2, P3, P4 | **Luồng quét tin chạy end-to-end** |
| D3 | P5, P6 | Bill + Tra cứu |
| D4 | P7, P8 | Người thân + Dashboard |
| D5 | P9 | Gia cố |
| D6 | P10 | Có số liệu đánh giá thật |
| D7 | P11 | Đóng băng, quay video, nộp |

**Nếu thiếu thời gian, cắt theo thứ tự:** dashboard đẹp → "đọc to" → báo cáo cộng đồng thật (dùng dữ liệu seed) → polling thay vì realtime. **Không cắt:** quét tin có giải thích, kiểm tra bill, Người thân, xử lý lỗi, riêng tư.

## Phân công gợi ý
| Vai trò | Phụ trách chính |
|---|---|
| Lead/Backend | P0, P1, P6, P7 (API), P9 (bảo mật) |
| AI engineer | P2, P3, P10 |
| Frontend | P4, P5, P7 (UI), P8, P9 (UX) |
| PM/Design | Mẫu demo, slide, video, PDF hướng dẫn (P11) |

## Lưu ý quan trọng
- **Tên model** trong `.env.example` là giá trị gợi ý: hãy kiểm tra danh sách model hiện hành trước khi chốt.
- **Số liệu lừa đảo** trên slide phải tra nguồn công khai mới nhất, không dùng số nhớ.
- Không dùng dữ liệu người thật trong mẫu demo; bill mẫu tự tạo.
- AI chỉ hỗ trợ cảnh báo; luôn nói rõ giới hạn này trong app, slide và video.


