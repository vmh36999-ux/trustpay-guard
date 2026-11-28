"use client";

import { useState, type FormEvent } from "react";
import FamilyRequestTracker from "@/components/FamilyRequestTracker";
import PageHeader from "@/components/PageHeader";

const CHANNELS = [
  { value: "zalo", label: "Zalo" },
  { value: "phone", label: "Điện thoại" },
  { value: "sms", label: "SMS" },
  { value: "email", label: "Email" },
  { value: "social", label: "Mạng xã hội khác" },
  { value: "website", label: "Website" },
  { value: "other", label: "Khác" },
] as const;

type SourceChannel = (typeof CHANNELS)[number]["value"];
type CreateResponse = { token?: string; link?: string; error?: string };

export default function FamilyPage() {
  const [summary, setSummary] = useState("");
  const [intendedAction, setIntendedAction] = useState("Chuyển tiền");
  const [counterparty, setCounterparty] = useState("");
  const [amount, setAmount] = useState("");
  const [requestedAction, setRequestedAction] = useState("");
  const [sourceChannel, setSourceChannel] = useState<SourceChannel>("zalo");
  const [messageExcerpt, setMessageExcerpt] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || !summary.trim()) return;

    setBusy(true);
    setError(null);
    setToken(null);
    setLink(null);
    try {
      const res = await fetch("/api/family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: summary.trim(),
          risk_level: "suspicious",
          reasons: [],
          context: {
            origin: "manual",
            intended_action: intendedAction,
            counterparty,
            amount,
            requested_action: requestedAction,
            source_channel: sourceChannel,
            message_excerpt: messageExcerpt,
          },
        }),
      });
      const payload = (await res.json().catch(() => null)) as CreateResponse | null;
      if (!res.ok || !payload || typeof payload.token !== "string" || typeof payload.link !== "string") {
        setError(payload?.error ?? "Không tạo được link xác nhận.");
        return;
      }
      setToken(payload.token);
      setLink(payload.link);
    } catch {
      setError("Không kết nối được hệ thống. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-shell page-shell-narrow">
      <PageHeader
        eyebrow="XÁC MINH CÙNG NGƯỜI THÂN"
        title="Nhờ người thân kiểm tra giao dịch"
        description="Tạo một yêu cầu xác minh để người thân xem tình huống và phản hồi trước khi bạn thực hiện giao dịch."
      />

      <div className="alert alert-info mb-5">
        Không nhập OTP, mật khẩu, số thẻ hoặc thông tin đăng nhập ngân hàng. Chỉ cung cấp nội dung cần thiết để người thân hiểu tình huống.
      </div>

      <form onSubmit={create} className="card space-y-5">
        <div>
          <h2 className="section-title">Thông tin tình huống</h2>
          <p className="helper-text">Trường có dấu * là bắt buộc.</p>
        </div>

        <div>
          <label htmlFor="family-summary" className="field-label">1. Chuyện gì đang xảy ra? *</label>
          <textarea
            id="family-summary"
            className="input min-h-[120px]"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            maxLength={600}
            placeholder="Ví dụ: Có người liên hệ nói tôi được nhận việc online và yêu cầu chuyển trước 500.000đ để làm hồ sơ."
            required
          />
          <p className="helper-text text-right">{summary.length}/600 ký tự</p>
        </div>

        <div>
          <label htmlFor="family-intended-action" className="field-label">2. Bạn đang định làm gì?</label>
          <select id="family-intended-action" className="input" value={intendedAction} onChange={(e) => setIntendedAction(e.target.value)}>
            <option>Chuyển tiền</option>
            <option>Cung cấp thông tin cá nhân</option>
            <option>Đăng nhập tài khoản</option>
            <option>Nhận hàng hoặc thanh toán</option>
            <option>Làm theo hướng dẫn của người lạ</option>
            <option>Khác</option>
          </select>
        </div>

        <div>
          <label htmlFor="family-counterparty" className="field-label">3. Ai đang yêu cầu bạn?</label>
          <input id="family-counterparty" className="input" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} maxLength={200} placeholder="Ví dụ: Người tuyển dụng qua Zalo tự xưng là công ty ABC" />
        </div>

        <div>
          <label htmlFor="family-amount" className="field-label">4. Số tiền liên quan (nếu có)</label>
          <input id="family-amount" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} maxLength={50} placeholder="Ví dụ: 500.000 đồng" />
        </div>

        <div>
          <label htmlFor="family-requested-action" className="field-label">5. Họ yêu cầu bạn làm gì?</label>
          <textarea id="family-requested-action" className="input min-h-[90px]" value={requestedAction} onChange={(e) => setRequestedAction(e.target.value)} maxLength={300} placeholder="Ví dụ: Chuyển phí hồ sơ trước khi được nhận việc." />
        </div>

        <div>
          <label htmlFor="family-channel" className="field-label">6. Họ liên hệ qua đâu?</label>
          <select id="family-channel" className="input" value={sourceChannel} onChange={(e) => setSourceChannel(e.target.value as SourceChannel)}>
            {CHANNELS.map((channel) => <option key={channel.value} value={channel.value}>{channel.label}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="family-excerpt" className="field-label">7. Trích đoạn tin nhắn (không bắt buộc)</label>
          <textarea id="family-excerpt" className="input min-h-[100px]" value={messageExcerpt} onChange={(e) => setMessageExcerpt(e.target.value)} maxLength={600} placeholder="Chỉ nhập nội dung cần xác minh. Không nhập thông tin đăng nhập hoặc mã bảo mật." />
          <p className="helper-text">{messageExcerpt.length}/600 ký tự</p>
        </div>

        {error && <p role="alert" className="alert alert-danger">{error}</p>}

        <button type="submit" className="btn-primary w-full" disabled={!summary.trim() || busy}>
          {busy ? "Đang tạo yêu cầu…" : "Tạo link gửi người thân"}
        </button>
      </form>

      {token && link && <div className="mt-6"><FamilyRequestTracker token={token} link={link} /></div>}
    </div>
  );
}
