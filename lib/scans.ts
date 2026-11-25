
import { supabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { Analysis } from "@/lib/ai/schema";

/**
 * Lưu metadata và tín hiệu phân tích.
 * Không lưu nội dung tin nhắn, số tài khoản hoặc dữ liệu gốc của người dùng.
 *
 * Việc lưu thống kê là best-effort:
 * nếu database lỗi thì vẫn trả kết quả phân tích cho người dùng.
 */
export async function saveScan(p: {
  kind: "text" | "url" | "bill" | "account";
  result: Analysis;
  signals: string[];
  userId?: string | null;
}): Promise<void> {
  if (!isSupabaseConfigured()) {
    return;
  }

  try {
    const { error } = await supabaseAdmin()
      .from("scans")
      .insert({
        user_id: p.userId ?? null,
        kind: p.kind,
        risk_level: p.result.risk_level,
        scam_type: p.result.scam_type,
        confidence: p.result.confidence,
        signals: p.signals,
      });

    if (error) {
      console.error("SAVE_SCAN_FAILED", {
        code: error.code,
        message: error.message,
      });
    }
  } catch (error) {
    console.error(
      "SAVE_SCAN_UNEXPECTED_ERROR",
      error instanceof Error ? error.message : "Unknown error"
    );
  }
}
