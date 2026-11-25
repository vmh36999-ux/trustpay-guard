
import type { Analysis, RiskLevel } from "./schema";
import type { Signal } from "@/lib/rules/text";

const RANK: Record<RiskLevel, number> = {
  safe: 0,
  suspicious: 1,
  dangerous: 2,
};

const HARD_DANGER_EVIDENCE =
  "Hệ thống nâng mức cảnh báo dựa trên tín hiệu nguy hiểm từ quy tắc.";

export function enforceFloor(
  analysis: Analysis,
  signals: Signal[],
): Analysis {
  const hardDangerSignals = signals.filter(
    (signal) => signal.level === "dangerous",
  );

  if (
    hardDangerSignals.length === 0 ||
    RANK[analysis.risk_level] >= RANK.dangerous
  ) {
    return analysis;
  }

  const signalScamType = hardDangerSignals.find(
    (signal) => signal.scamType,
  )?.scamType;

  // UPDATED: Ưu tiên bằng chứng từ Rule Engine.
  const reasons = [
    ...new Set([
      ...hardDangerSignals.map((signal) => signal.text),
      ...analysis.reasons,
    ]),
  ].slice(0, 5);

  // UPDATED: Giữ evidence_used tối đa 10 phần tử.
  const evidenceItems = [
    ...new Set([
      ...analysis.evidence_used,
      ...hardDangerSignals.map((signal) => signal.text),
      HARD_DANGER_EVIDENCE,
    ]),
  ].filter((item) => item !== HARD_DANGER_EVIDENCE);

  const evidence_used = [
    ...evidenceItems.slice(0, 9),
    HARD_DANGER_EVIDENCE,
  ];

  const isLotteryPrize = signalScamType === "lottery_prize";

  const safeAction = isLotteryPrize
    ? "Không chuyển tiền hoặc đóng phí để nhận thưởng. Hãy xác minh qua kênh chính thức."
    : "Tạm dừng giao dịch. Không chuyển tiền hoặc cung cấp OTP, mật khẩu trước khi xác minh.";

  // UPDATED: Không để headline và nội dung chia sẻ mâu thuẫn với mức rủi ro.
  return {
    ...analysis,
    risk_level: "dangerous",

    // Khi rule và AI mâu thuẫn, giới hạn confidence để tránh thể hiện quá chắc chắn.
    confidence: Math.min(analysis.confidence, 0.7),

    scam_type: signalScamType ?? analysis.scam_type,

    headline: isLotteryPrize
      ? "Cảnh báo: yêu cầu chuyển tiền để nhận thưởng"
      : "Phát hiện dấu hiệu nguy hiểm cần xác minh ngay",

    reasons,

    actions: [
      ...new Set([safeAction, ...analysis.actions]),
    ].slice(0, 5),

    evidence_used,

    share_message: isLotteryPrize
      ? "Nội dung có dấu hiệu yêu cầu chuyển tiền trước để nhận thưởng. Hãy tạm dừng và xác minh thông tin qua kênh chính thức trước khi thanh toán."
      : "Hệ thống phát hiện dấu hiệu nguy hiểm trong nội dung này. Hãy tạm dừng giao dịch và xác minh qua kênh chính thức.",

    limitations:
      "Mức cảnh báo được nâng bởi quy tắc hệ thống; cần xác minh qua kênh chính thức.",
  };
}
