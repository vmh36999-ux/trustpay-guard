import { supabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { Analysis } from "@/lib/ai/schema";

/** Chỉ lưu nhãn + tín hiệu ẩn danh, KHÔNG lưu nội dung gốc. */
export async function saveScan(p: {
  kind: "text" | "url" | "bill" | "account";
  result: Analysis;
  signals: string[];
  userId?: string | null;
}) {
  if (!isSupabaseConfigured()) return;
  try {
    await supabaseAdmin().from("scans").insert({
      user_id: p.userId ?? null,
      kind: p.kind,
      risk_level: p.result.risk_level,
      scam_type: p.result.scam_type,
      confidence: p.result.confidence,
      signals: p.signals,
    });
  } catch {
    /* lưu thống kê thất bại không được làm hỏng kết quả trả về */
  }
}
