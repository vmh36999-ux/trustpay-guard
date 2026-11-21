"use client";
import { useEffect, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, CartesianGrid } from "recharts";
import { authHeader } from "@/lib/supabase/browser";

type Stats = { total: number; dangerous: number; byDay: { day: string; total: number; dangerous: number }[]; byType: { type: string; count: number }[] };

export default function AdminPage() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/admin/stats?days=30", { headers: await authHeader() });
      const j = await res.json();
      res.ok ? setS(j) : setErr(j.error);
    })();
  }, []);

  if (err) return <p className="card">{err}. Hãy đăng nhập bằng tài khoản admin.</p>;
  if (!s) return <p>Đang tải…</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Xu hướng lừa đảo (30 ngày)</h1>
      <div className="grid grid-cols-2 gap-3">
        <div className="card"><div className="text-3xl font-bold">{s.total}</div>lượt kiểm tra</div>
        <div className="card"><div className="text-3xl font-bold text-danger">{s.dangerous}</div>mức nguy hiểm</div>
      </div>
      <div className="card h-64"><ResponsiveContainer><LineChart data={s.byDay}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis allowDecimals={false} /><Tooltip /><Line dataKey="total" name="Tổng" stroke="#2563eb" /><Line dataKey="dangerous" name="Nguy hiểm" stroke="#dc2626" /></LineChart></ResponsiveContainer></div>
      <div className="card h-64"><ResponsiveContainer><BarChart data={s.byType}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="type" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#2563eb" /></BarChart></ResponsiveContainer></div>
      {/* TODO(P8): nhãn tiếng Việt cho scam_type, bộ lọc 7/30 ngày */}
    </div>
  );
}
