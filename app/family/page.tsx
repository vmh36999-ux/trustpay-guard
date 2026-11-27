"use client";

import { useState } from "react";
import FamilyRequestTracker from "@/components/FamilyRequestTracker";

const CHANNELS = [
  { value: "zalo", label: "Zalo" },
  { value: "phone", label: "Điện thoại" },
  { value: "sms", label: "SMS" },
  { value: "email", label: "Email" },
  { value: "social", label: "Mạng xã hội khác" },
  { value: "website", label: "Website" },
  { value: "other", label: "Khác" },
] as const;

type SourceChannel =
  (typeof CHANNELS)[number]["value"];

type CreateResponse = {
  token?: string;
  link?: string;
  error?: string;
};

export default function FamilyPage() {
  const [summary, setSummary] = useState("");
  const [intendedAction, setIntendedAction] = useState("Chuyển tiền");
  const [counterparty, setCounterparty] = useState("");
  const [amount, setAmount] = useState("");
  const [requestedAction, setRequestedAction] = useState("");
  const [sourceChannel, setSourceChannel] =
    useState<SourceChannel>("zalo");
  const [messageExcerpt, setMessageExcerpt] = useState("");

  const [token, setToken] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (busy || !summary.trim()) return;

    setBusy(true);
    setError(null);
    setToken(null);
    setLink(null);

    try {
      const res = await fetch("/api/family", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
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

      const payload = (await res.json().catch(() => null)) as
        | CreateResponse
        | null;

      if (
        !res.ok ||
        !payload ||
        typeof payload.token !== "string" ||
        typeof payload.link !== "string"
      ) {
        setError(
          payload?.error ?? "Không tạo được link xác nhận.",
        );
        return;
      }

      setToken(payload.token);
      setLink(payload.link);
    } catch {
      setError(
        "Không kết nối được hệ thống. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">
        Nhờ người thân kiểm tra giao dịch
      </h1>

      <p className="text-slate-600">
        Hãy mô tả tình huống để người thân biết cần kiểm tra điều gì.
        Không nhập OTP, mật khẩu, số thẻ hoặc thông tin đăng nhập ngân hàng.
      </p>

      <div className="card space-y-3">
        <label className="block font-semibold">
          1. Chuyện gì đang xảy ra? *
        </label>

        <textarea
          className="input min-h-[110px]"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={600}
          placeholder="Ví dụ: Có người liên hệ nói tôi được nhận việc online và yêu cầu chuyển trước 500.000đ để làm hồ sơ."
        />

        <p className="text-right text-xs text-slate-500">
          {summary.length}/600 ký tự
        </p>

        <label className="block font-semibold">
          2. Bạn đang định làm gì?
        </label>

        <select
          className="input"
          value={intendedAction}
          onChange={(e) => setIntendedAction(e.target.value)}
        >
          <option>Chuyển tiền</option>
          <option>Cung cấp thông tin cá nhân</option>
          <option>Đăng nhập tài khoản</option>
          <option>Nhận hàng hoặc thanh toán</option>
          <option>Làm theo hướng dẫn của người lạ</option>
          <option>Khác</option>
        </select>

        <label className="block font-semibold">
          3. Ai đang yêu cầu bạn?
        </label>

        <input
          className="input"
          value={counterparty}
          onChange={(e) => setCounterparty(e.target.value)}
          maxLength={200}
          placeholder="Ví dụ: Người tuyển dụng qua Zalo tự xưng là công ty ABC"
        />

        <label className="block font-semibold">
          4. Số tiền liên quan (nếu có)
        </label>

        <input
          className="input"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          maxLength={50}
          placeholder="Ví dụ: 500.000 đồng"
        />

        <label className="block font-semibold">
          5. Họ yêu cầu bạn làm gì?
        </label>

        <textarea
          className="input min-h-[80px]"
          value={requestedAction}
          onChange={(e) => setRequestedAction(e.target.value)}
          maxLength={300}
          placeholder="Ví dụ: Chuyển phí hồ sơ trước khi được nhận việc."
        />

        <label className="block font-semibold">
          6. Họ liên hệ qua đâu?
        </label>

        <select
          className="input"
          value={sourceChannel}
          onChange={(e) =>
            setSourceChannel(e.target.value as SourceChannel)
          }
        >
          {CHANNELS.map((channel) => (
            <option key={channel.value} value={channel.value}>
              {channel.label}
            </option>
          ))}
        </select>

        <label className="block font-semibold">
          7. Trích đoạn tin nhắn (không bắt buộc)
        </label>

        <textarea
          className="input min-h-[90px]"
          value={messageExcerpt}
          onChange={(e) => setMessageExcerpt(e.target.value)}
          maxLength={600}
          placeholder="Chỉ nhập nội dung cần xác minh. Không nhập thông tin đăng nhập hoặc mã bảo mật."
        />
      </div>

      <button
        type="button"
        className="btn-primary w-full py-4"
        disabled={!summary.trim() || busy}
        onClick={create}
      >
        {busy ? "Đang tạo yêu cầu…" : "Tạo link gửi người thân"}
      </button>

      {error && (
        <p className="rounded-xl bg-danger-bg p-3 text-danger">
          {error}
        </p>
      )}

      {token && link && (
        <FamilyRequestTracker
          token={token}
          link={link}
        />
      )}
    </div>
  );
}