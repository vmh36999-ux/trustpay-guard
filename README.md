# TrustPay Guard

Trợ lý AI "kiểm tra trước khi tin, trước khi chuyển": nhận diện lừa đảo qua tin nhắn/link/ảnh, kiểm tra bill chuyển khoản, tra cứu STK/SĐT từ dữ liệu cộng đồng, và nhờ người thân xác nhận.

> Link sản phẩm: _(điền sau khi deploy)_ · Kế hoạch triển khai: [`PLAN.md`](./PLAN.md)

## Chạy cục bộ
```bash
cp .env.example .env.local      # điền GEMINI_API_KEY, Supabase, ACCOUNT_HASH_SALT
npm install
npm run dev                     # http://localhost:3000
npm test                        # unit test rule engine / schema
npm run typecheck
npm run eval                    # đánh giá chất lượng AI (cần API key)
```
Cơ sở dữ liệu: chạy `supabase/migrations/001_init.sql` trong Supabase SQL Editor, tạo 3 tài khoản demo rồi chạy `supabase/seed.sql`.

> Khi chưa cấu hình Supabase, `/scan` và `/bill` vẫn chạy (chỉ không lưu thống kê). `/lookup`, `/family`, `/admin` cần Supabase.

## Cấu trúc
```
app/            Trang (App Router) + API routes
components/     RiskBadge, ResultCard, ImageUpload, SpeakButton
lib/ai/         schema (Zod + JSON schema), prompts, analyze (Gemini structured output), guardrail, fallback
lib/rules/      text, url, account, brands (rule engine → tín hiệu cho AI)
lib/privacy/    che dữ liệu nhạy cảm
lib/supabase/   admin (server) / browser (client)
supabase/       migration + seed
tests/          unit test + eval/ (dataset + script đánh giá)
samples/ docs/  mẫu demo, dàn ý slide/video/hướng dẫn
```

## Công nghệ
Next.js 14 (App Router), TypeScript, Tailwind CSS, Supabase (Postgres/Auth), Upstash Redis (tùy chọn), Google Gemini API, Zod, Recharts, Vitest.

## Tài sản có sẵn, thư viện mã nguồn mở, công cụ AI đã dùng
> TODO(P11): điền đầy đủ và trung thực.
- Thư viện: Next.js, React, Tailwind CSS, Zod, Recharts, @supabase/supabase-js, @upstash/*, @google/genai, Vitest, tsx (kèm giấy phép).
- Công cụ AI: Google Gemini API (lõi sản phẩm); công cụ AI hỗ trợ viết code/tài liệu: _(ghi rõ tên)_.
- Dữ liệu mẫu: tự tạo, ẩn danh, không chứa dữ liệu người thật.

## Quyền riêng tư và giới hạn
- Nội dung người dùng gửi chỉ dùng để phân tích, không lưu; chỉ lưu nhãn loại kịch bản + mức rủi ro ẩn danh để thống kê.
- Ảnh xử lý trong bộ nhớ, không ghi đĩa. STK/SĐT chỉ lưu dạng hash (có salt).
- AI có thể sai; kết quả chỉ để tham khảo, quyết định cuối cùng thuộc về người dùng.

