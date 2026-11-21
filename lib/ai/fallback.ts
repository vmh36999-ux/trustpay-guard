import type { Analysis } from "./schema";
import type { Signal } from "@/lib/rules/text";

/** Kết quả dự phòng khi AI lỗi: demo không bao giờ trắng màn hình. */
export function fallbackFromRules(signals: Signal[]): Analysis {
  const hasDanger = signals.some((s) => s.level === "dangerous");
  const reasons = signals.filter((s) => s.level).map((s) => s.text).slice(0, 5);
  return {
    risk_level: hasDanger ? "dangerous" : "suspicious",
    confidence: 0.4,
    scam_type: "other",
    headline: hasDanger
      ? "Có dấu hiệu nguy hiểm, hãy dừng lại và kiểm tra"
      : "AI tạm thời bận, đây là kết quả sơ bộ từ quy tắc",
    reasons: reasons.length ? reasons : ["Chưa thể phân tích đầy đủ. Hãy thận trọng khi liên quan đến tiền."],
    actions: [
      "Không bấm link, không cung cấp OTP hay mật khẩu",
      "Liên hệ ngân hàng qua số hotline in trên thẻ hoặc trong app chính thức",
      "Hỏi người thân tin cậy trước khi chuyển tiền",
    ],
    evidence_used: signals.map((s) => s.text).slice(0, 10),
    share_message: "Mình vừa nhận một tin nhắn đáng ngờ liên quan đến chuyển tiền. Bạn xem giúp mình trước khi mình làm gì nhé.",
    limitations: "Kết quả sơ bộ từ quy tắc, chưa có phân tích AI.",
  };
}
