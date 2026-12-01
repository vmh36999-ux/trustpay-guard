# TrustPay Guard

**Kiểm tra trước khi tin, trước khi chuyển.**

TrustPay Guard là ứng dụng hỗ trợ phát hiện và phòng tránh lừa đảo trực tuyến, giúp người dùng nhận diện những dấu hiệu bất thường trong tin nhắn, đường link, tài khoản ngân hàng và hóa đơn chuyển khoản.

Ứng dụng hướng đến việc giúp người dùng đưa ra quyết định an toàn hơn trước các tình huống có nguy cơ mất tiền, đặc biệt khi đối mặt với những thủ đoạn giả danh ngân hàng, cơ quan chức năng, người thân hoặc yêu cầu chuyển khoản khẩn cấp.

**Production:** https://trustpay-guard-talent.vercel.app  
**Source code:** https://github.com/vmh36999-ux/trustpay-guard

---

## 1. Key Features

### AI Scam Detection
- Phân tích nội dung tin nhắn và tình huống đáng ngờ.
- Phát hiện các dấu hiệu giả danh, lừa đảo và thao túng tâm lý.
- Phân tích đường dẫn và các tín hiệu rủi ro liên quan.
- Trả về mức độ rủi ro, bằng chứng và khuyến nghị xử lý.
- Kết hợp AI, rule-based detection và guardrails để tăng độ tin cậy.

### Bank Transfer Bill Verification
- Nhận diện và trích xuất thông tin từ ảnh biên lai chuyển khoản.
- Kiểm tra các trường thông tin giao dịch và dấu hiệu bất thường.
- Đối chiếu thông tin trích xuất để hỗ trợ phát hiện hóa đơn đáng ngờ.
- Khuyến nghị người nhận xác minh số dư và lịch sử giao dịch thực tế trước khi giao hàng.

### Community Lookup & Reporting
- Tra cứu số tài khoản ngân hàng và số điện thoại.
- Hỗ trợ nhận diện mục tiêu đã được cộng đồng báo cáo.
- Cho phép người dùng gửi báo cáo về các đối tượng nghi ngờ lừa đảo.
- Tổng hợp dữ liệu báo cáo để cung cấp thêm thông tin tham khảo.

### Family Verification
- Tạo yêu cầu xác nhận và chia sẻ liên kết với người thân.
- Cho phép người thân xem tình huống và thực hiện xác minh độc lập.
- Hỗ trợ lựa chọn kênh xác minh như website, số điện thoại, ứng dụng hoặc gặp trực tiếp.
- Cập nhật trạng thái phản hồi để người gửi theo dõi.

### Admin Dashboard
- Theo dõi dữ liệu phân tích và báo cáo cộng đồng.
- Tổng hợp các nhóm rủi ro và xu hướng đáng chú ý.
- Hỗ trợ quản trị thông qua phân quyền tài khoản.

---

## 2. System Architecture

```text
                 User Interface
                       |
                 Next.js App
                       |
                  API Routes
                       |
              Analysis Pipeline
                       |
          +------------+------------+
          |            |            |
       Rule Engine    OCR       RAG Retrieval
          |            |            |
          +------------+------------+
                       |
                AI Analysis
                       |
                Ollama Gateway
                       |
                 Qwen Model
                       |
             Guardrails & Fallback
                       |
                Analysis Result
                       |
          +------------+------------+
          |            |            |
       Supabase      Family       Community
       Database    Verification    Reports
```

### Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 14, React, TypeScript, Tailwind CSS |
| Backend | Next.js App Router, REST API |
| AI Inference | Ollama, Qwen3 |
| AI Reliability | JSON Schema, Zod, Guardrails, Fallback |
| Knowledge Retrieval | RAG |
| OCR | Tesseract.js |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Rate Limiting | Redis, in-memory fallback |
| Testing | Vitest, Testing Library |
| Deployment | Vercel |

---

## 3. Project Structure

```text
trustpay-guard/
├── app/
│   ├── api/
│   │   ├── scan/
│   │   ├── bill/
│   │   ├── lookup/
│   │   ├── report/
│   │   ├── family/
│   │   └── admin/
│   ├── scan/
│   ├── bill/
│   ├── lookup/
│   ├── family/
│   ├── admin/
│   └── login/
│
├── components/
│   ├── ResultCard.tsx
│   ├── RiskBadge.tsx
│   ├── ImageUpload.tsx
│   └── SpeakButton.tsx
│
├── lib/
│   ├── ai/
│   ├── rag/
│   ├── rules/
│   ├── ocr/
│   ├── privacy/
│   ├── supabase/
│   ├── auth.ts
│   └── ratelimit.ts
│
├── supabase/
│   └── migrations/
│
├── tests/
│   ├── api/
│   └── eval/
│
├── scripts/
├── public/
├── .env.example
├── package.json
└── README.md
```

---

## 4. Getting Started

### Requirements

- Node.js 22 or compatible version.
- npm.
- Supabase project.
- Ollama inference endpoint accessible from the application server.
- Redis instance (optional).

### Installation

Clone the repository:

```bash
git clone https://github.com/vmh36999-ux/trustpay-guard.git
cd trustpay-guard
```

Install dependencies:

```bash
npm ci
```

Create the environment file:

```powershell
Copy-Item .env.example .env.local
```

Configure the required environment variables.

### Environment Variables

| Variable | Description |
|---|---|
| `OLLAMA_BASE_URL` | Ollama API endpoint |
| `OLLAMA_MODEL` | Model used for analysis |
| `OLLAMA_GATEWAY_TOKEN` | Optional gateway authentication |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-side service key |
| `ACCOUNT_HASH_SALT` | Secret salt for hashing account lookup targets |
| `APP_BASE_URL` | Public application URL |
| `REDIS_URL` | Optional Redis connection URL |

Use the actual variable names from `.env.example` in your local version. Never commit `.env.local` or expose secret keys.

### Database Setup

1. Create a Supabase project.
2. Configure the Supabase environment variables.
3. Run the database migrations in the appropriate order:
   - `supabase/migrations/001_init.sql`
   - `lib/supabase/migrations/002_family_verification.sql`
4. Configure authentication and database permissions.
5. Verify that the required tables and columns exist.

### Run Locally

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

---

## 5. Testing & Validation

Run TypeScript checks:

```bash
npm run typecheck
```

Run the test suite:

```bash
npm test
```

Build for production:

```bash
npm run build
```

Run AI evaluation when the required environment and inference service are available:

```bash
npm run eval
```

---

## 6. Security & Privacy

TrustPay Guard is designed with privacy and security considerations:

- Sensitive information is masked before being stored where applicable.
- Bank account and phone lookup targets are hashed rather than stored as plain identifiers.
- AI outputs are validated against structured schemas.
- Rule-based signals and guardrails help prevent unsafe risk downgrades.
- API endpoints use rate limiting.
- Authentication and role-based access control protect restricted features.
- Secrets are kept in environment variables and are not exposed to client-side code.

---

## 7. Important Limitations

TrustPay Guard is a decision-support tool, not a financial institution or an official transaction verification service.

- AI analysis may produce incorrect or incomplete results.
- A low-risk result does not guarantee that a message, website or transaction is safe.
- Community lookup depends on available reports and does not represent a complete database of fraud.
- An uploaded transfer receipt cannot independently prove that money has arrived.
- Users should verify transactions directly through their bank's official application or support channels.

**Always verify independently before transferring money or delivering goods.**

---

## 8. Project Goal

TrustPay Guard aims to make online fraud prevention more accessible by combining AI-assisted analysis, technical detection rules, community information and family-based verification into one platform.

**Check before trusting. Verify before transferring.**
