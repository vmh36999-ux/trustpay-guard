"use client";
import { useState } from "react";

export default function FamilyPage() {
  const [summary, setSummary] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    const res = await fetch("/api/family", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ summary, risk_level: "suspicious", reasons: [] }),
    });
    const j = await res.json();
    if (!res.ok) return setError(j.error);
    setLink(j.link);
    // TODO(P7): polling trạng thái (3–5s) để người nhờ thấy phản hồi của người thân.
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Nhờ người thân xác nhận</h1>
      <p className="text-slate-600">Mô tả ngắn việc bạn sắp làm (đừng ghi số thẻ, mật khẩu hay OTP). Gửi link cho con cháu để họ xác nhận.</p>
      <textarea className="input min-h-[120px]" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Ví dụ: Có người nhắn mình chuyển 5 triệu để nhận việc làm thêm…" />
      <button className="btn-primary w-full" disabled={!summary} onClick={create}>Tạo link gửi người thân</button>
      {error && <p className="rounded-xl bg-danger-bg p-3 text-danger">{error}</p>}
      {link && <p className="break-all rounded-xl bg-blue-50 p-3">{link}</p>}
    </div>
  );
}
