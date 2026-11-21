"use client";
import { useEffect, useState } from "react";
import RiskBadge from "@/components/RiskBadge";
import type { RiskLevel } from "@/lib/ai/schema";

type Req = { summary: string; risk_level: RiskLevel; reasons: string[]; status: string; responder_note?: string };

export default function FamilyConfirm({ params }: { params: { token: string } }) {
  const [req, setReq] = useState<Req | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const res = await fetch(`/api/family/${params.token}`);
    const j = await res.json();
    res.ok ? setReq(j) : setErr(j.error);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  async function reply(decision: "confirmed_safe" | "stop") {
    const res = await fetch(`/api/family/${params.token}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }),
    });
    if (res.ok) load(); else setErr((await res.json()).error);
  }

  if (err) return <p className="card text-lg">{err}</p>;
  if (!req) return <p>Đang tải…</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Người thân nhờ bạn xem giúp</h1>
      <RiskBadge level={req.risk_level} />
      <p className="card text-xl">{req.summary}</p>
      {req.reasons.length > 0 && <ul className="card list-disc pl-8">{req.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      {req.status === "pending" ? (
        <div className="grid gap-3">
          <button className="btn bg-safe text-white" onClick={() => reply("confirmed_safe")}>✅ Xác nhận an toàn</button>
          <button className="btn bg-danger text-white" onClick={() => reply("stop")}>🛑 Dừng lại, đừng chuyển</button>
        </div>
      ) : (
        <p className="card text-xl font-bold">{req.status === "stop" ? "🛑 Đã báo người thân: DỪNG LẠI" : "✅ Đã xác nhận an toàn"}</p>
      )}
    </div>
  );
}
