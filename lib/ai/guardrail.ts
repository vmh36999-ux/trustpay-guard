import type { Analysis, RiskLevel } from "./schema";
import type { Signal } from "@/lib/rules/text";

const RANK: Record<RiskLevel, number> = { safe: 0, suspicious: 1, dangerous: 2 };

/**
 * AI không được hạ xuống dưới "dangerous" khi có bằng chứng cứng.
 * "suspicious" chỉ là gợi ý cho AI cân nhắc, không phải sàn cứng.
 */
export function enforceFloor(a: Analysis, signals: Signal[]): Analysis {
  const hasHardDanger = signals.some((s) => s.level === "dangerous");
  if (hasHardDanger && RANK[a.risk_level] < RANK.dangerous) {
    a.risk_level = "dangerous";
    a.evidence_used.push("Hệ thống nâng mức cảnh báo dựa trên quy tắc/dữ liệu cộng đồng");
  }
  return a;
}
