/**
 * P13.2: Detects gambling/betting promotions in fetched website evidence.
 *
 * This is a risk signal, not a legal determination. A website should not be
 * described as illegal solely from a keyword; the UI should explain the
 * observable evidence and advise users to verify licensing with authorities.
 */

export type GamblingRisk = "none" | "suspicious" | "dangerous";

export interface GamblingDetection {
  risk: GamblingRisk;
  signals: string[];
}

function normalizeVietnamese(value: string): string {
  return value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

const GAMBLING_ACTIVITY_PATTERNS: Array<[RegExp, string]> = [
  [/\btai xiu\b|\btai-xiu\b/, "Có nội dung quảng bá trò chơi Tài Xỉu"],
  [/\bxoc dia\b|\bxoc-dia\b/, "Có nội dung quảng bá trò chơi Xóc Đĩa"],
  [/\bcasino\b|\bslot game\b|\bbaccarat\b|\bpoker\b/, "Có nội dung quảng bá casino hoặc trò chơi đặt cược"],
  [/\bca do\b|\bdat cuoc\b|\bcuoc bong da\b|\bkeo bong da\b|\bnha cai\b/, "Có nội dung quảng bá cá cược hoặc nhà cái"],
  [/\bchoi bai doi thuong\b|\bgame bai doi thuong\b/, "Có nội dung quảng bá game bài đổi thưởng"],
];

const MONEY_OR_BETTING_PATTERNS: Array<[RegExp, string]> = [
  [/\bnap tien\b|\bnap rut\b|\brut tien\b|\bchuyen tien\b/, "Có đề cập nạp, rút hoặc chuyển tiền"],
  [/\bcuoc\b|\bdat cuoc\b|\bkeo\b|\bty le cuoc\b/, "Có đề cập đặt cược hoặc tỷ lệ cược"],
  [/\bdoi thuong\b|\bnhan thuong\b|\bthuong tien\b|\bkiem tien\b|\bkiem tien that\b/, "Có nội dung hứa hẹn tiền thưởng hoặc kiếm tiền"],
  [/\bdai ly\b|\bhoa hong\b|\bcong tac vien\b/, "Có nội dung tuyển đại lý hoặc hưởng hoa hồng"],
];

export function detectGamblingSignals(input: string): GamblingDetection {
  const text = normalizeVietnamese(input || "");
  if (!text) return { risk: "none", signals: [] };

  const activity = GAMBLING_ACTIVITY_PATTERNS
    .filter(([pattern]) => pattern.test(text))
    .map(([, message]) => message);

  if (activity.length === 0) return { risk: "none", signals: [] };

  const money = MONEY_OR_BETTING_PATTERNS
    .filter(([pattern]) => pattern.test(text))
    .map(([, message]) => message);

  const explicitBetting = /\bca do\b|\bdat cuoc\b|\bnha cai\b|\bkeo bong da\b|\bty le cuoc\b/.test(text);
  const onlineTxxMoney = /\btai xiu\b/.test(text) &&
    (/\bonline\b/.test(text) || /\btruc tuyen\b/.test(text)) &&
    (/\bkiem tien\b|\bnap tien\b|\brut tien\b|\bdoi thuong\b|\bnhan thuong\b/.test(text));

  if (explicitBetting || onlineTxxMoney || money.length > 0) {
    return {
      risk: "dangerous",
      signals: [...activity, ...money].filter((item, index, all) => all.indexOf(item) === index),
    };
  }

  return {
    risk: "suspicious",
    signals: activity,
  };
}

/**
 * Applies the deterministic gambling signal after the AI/pipeline decision.
 * It never downgrades an existing dangerous result.
 */
const LEGALITY_NOTICE =
  "Không thể xác nhận tính hợp pháp của hoạt động đặt cược chỉ từ nội dung website. Hãy tránh nạp tiền và kiểm tra giấy phép qua cơ quan có thẩm quyền.";

const MAX_REASONS = 5;
const MAX_EVIDENCE = 10;

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

export function applyGamblingRiskDecision<
  T extends { risk_level: string; reasons?: string[]; signals?: string[] }
>(analysis: T, detection: GamblingDetection): T {
  if (detection.risk === "none" || detection.signals.length === 0) return analysis;

  // AnalysisSchema va giao dien ResultCard su dung risk_level, khong phai risk.
  // Khong tao them truong risk de tranh hai ket qua mau thuan trong API response.
  const riskLevel =
    analysis.risk_level === "dangerous" || detection.risk === "dangerous"
      ? "dangerous"
      : "suspicious";

  const reasons = [
    ...(analysis.reasons ?? []),
    ...detection.signals,
    "Không thể xác nhận tính hợp pháp của hoạt động đặt cược chỉ từ nội dung website. Hãy tránh nạp tiền và kiểm tra giấy phép qua cơ quan có thẩm quyền.",
  ].filter((item, index, all) => all.indexOf(item) === index);

  const signals = [
    ...(analysis.signals ?? []),
    ...detection.signals,
  ].filter((item, index, all) => all.indexOf(item) === index);

  return { ...analysis, risk_level: riskLevel, reasons, signals } as T;
}
