import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const user = await getUser(req).catch(() => null);
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Không có quyền" }, { status: 403 });

  const days = Math.min(Number(new URL(req.url).searchParams.get("days") ?? 30), 90);
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await supabaseAdmin()
    .from("scans")
    .select("scam_type,risk_level,created_at")
    .gte("created_at", since)
    .limit(10_000);
  if (error) return NextResponse.json({ error: "Lỗi đọc dữ liệu" }, { status: 500 });

  const byDay: Record<string, { day: string; total: number; dangerous: number }> = {};
  const byType: Record<string, number> = {};
  let dangerous = 0;
  for (const r of data ?? []) {
    const day = r.created_at.slice(0, 10);
    byDay[day] ??= { day, total: 0, dangerous: 0 };
    byDay[day].total++;
    if (r.risk_level === "dangerous") {
      byDay[day].dangerous++;
      dangerous++;
    }
    if (r.scam_type && r.scam_type !== "none") byType[r.scam_type] = (byType[r.scam_type] ?? 0) + 1;
  }
  return NextResponse.json({
    total: data?.length ?? 0,
    dangerous,
    byDay: Object.values(byDay).sort((a, b) => a.day.localeCompare(b.day)),
    byType: Object.entries(byType).map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
  });
}
