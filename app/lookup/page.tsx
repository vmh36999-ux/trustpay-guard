"use client";
import { useState } from "react";
import ResultCard from "@/components/ResultCard";
import { useAnalyze } from "@/lib/useAnalyze";
import { authHeader } from "@/lib/supabase/browser";

type Extra = { reporters: number; lastReported: string | null };

export default function LookupPage() {
  const [type, setType] = useState<"account" | "phone" | "url">("account");
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const { loading, error, data, run } = useAnalyze<Extra>("/api/lookup");

  async function report() {
    setMsg(null);
    const res = await fetch("/api/report", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ type, value, scam_type: data?.result.scam_type ?? "other" }),
    });
    const j = await res.json();
    setMsg(res.ok ? "Cảm ơn bạn đã báo cáo!" : j.error ?? "Không báo cáo được");
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Tra số tài khoản / SĐT / link</h1>
      <select className="input" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
        <option value="account">Số tài khoản</option>
        <option value="phone">Số điện thoại</option>
        <option value="url">Đường link / tên miền</option>
      </select>
      <input className="input" placeholder="Nhập giá trị cần tra…" value={value} onChange={(e) => setValue(e.target.value)} />
      <button className="btn-primary w-full" disabled={loading || value.length < 3} onClick={() => run({ type, value })}>
        {loading ? "Đang tra…" : "Tra cứu"}
      </button>
      {error && <p className="rounded-xl bg-danger-bg p-3 text-danger">{error}</p>}
      {data && (
        <>
          <p className="card text-lg">Số người đã báo cáo: <b>{data.reporters}</b></p>
          <ResultCard r={data.result} aiFailed={data.aiFailed} />
          <button className="btn-ghost" onClick={report}>🚩 Báo cáo đối tượng này</button>
          {msg && <p>{msg} <span className="text-sm text-slate-500">(Cần đăng nhập để báo cáo)</span></p>}
        </>
      )}
    </div>
  );
}
