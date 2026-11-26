
import type { Analysis } from "@/lib/ai/schema";

export type Signal = {
  text: string;
  level?: "suspicious" | "dangerous";
  scamType?: Analysis["scam_type"];
};

// UPDATED: Phát hiện hành vi yêu cầu thanh toán trước để nhận thưởng.
const DIRECT_PAYMENT_FOR_PRIZE =
  /(?:chuyển(?:\s+khoản)?|nạp|gửi|đóng|nộp|thanh toán)\s+(?:(?:tiền|khoản|phí|lệ phí)\s+)?(?:trước\s+)?(?:[\d.,]+\s*)?(?:vnd|vnđ|đồng)?[^.!?;\n]{0,50}?(?:để|mới|thì|trước khi|sau đó|rồi)\s+(?:được\s+)?(?:nhận|lấy|rút)\s+(?:được\s+)?(?:thưởng|quà|giải)/u;

// UPDATED: Phát hiện mô hình thu phí để nhận thưởng.
const FEE_FOR_PRIZE =
  /(?:phí|lệ phí|thuế|tiền xác minh)[^.!?;\n]{0,30}?(?:để\s+)?(?:nhận|lấy)\s+(?:được\s+)?(?:thưởng|quà|giải)/u;

// UPDATED: Tránh cảnh báo dangerous với câu phủ định.
function isNegatedPayment(
  text: string,
  matchIndex: number,
): boolean {
  const prefix = text.slice(
    Math.max(0, matchIndex - 40),
    matchIndex,
  );

  return /(?:^|[\s,;:.!?])(?:không|đừng|chớ)(?:\s+\S+){0,2}\s*$/u.test(
    prefix,
  );
}

// UPDATED: Chỉ phát hiện hành vi tiết lộ OTP cho người khác
// hoặc qua kênh liên lạc, không coi việc nhập OTP vào app là nguy hiểm.
const OTP_DISCLOSURE_PATTERN =
  /(?:đọc|gửi|cung cấp|chia sẻ|tiết lộ|cho biết|nhắn|chuyển tiếp|đưa)\s+(?:(?:mã)\s+)?(?:otp|mã\s+xác\s+thực|mã\s+xác\s+nhận|mã\s+pin|cvv)[^.!?;\n]{0,40}?(?:cho\s+(?:tôi|chúng tôi|nhân viên(?:\s+\w+){0,2}|người\s+(?:gọi|lạ)|bên kia|họ|bất kỳ ai|ngân hàng|công an)|qua\s+(?:điện thoại|cuộc gọi|zalo|sms|messenger|facebook|telegram|chat|email))/giu;

// UPDATED: Nhận diện câu phủ định trước hành động tiết lộ OTP.
function isNegatedOtpDisclosure(
  text: string,
  matchIndex: number,
): boolean {
  const prefix = text.slice(
    Math.max(0, matchIndex - 60),
    matchIndex,
  );

  const directNegation =
    /(?:^|[\s,;:.!?])(?:tuyệt đối\s+)?(?:không(?:\s+(?:được|nên|bao giờ|được phép))?|đừng(?:\s+bao giờ)?|chớ)\s*$/iu;

  const negatedRequest =
    /(?:^|[\s,;:.!?])không\s+(?:yêu cầu|đề nghị)\s+(?:bạn\s+)?$/iu;

  return (
    directNegation.test(prefix) ||
    negatedRequest.test(prefix)
  );
}

export function textSignals(raw: string): Signal[] {
  const t = raw.toLowerCase();
  const out: Signal[] = [];

  const add = (
    text: string,
    level?: Signal["level"],
    scamType?: Signal["scamType"],
  ) => out.push({ text, level, scamType });

  // Nhắc đến OTP, mật khẩu, PIN: chỉ là tín hiệu suspicious.
  if (
    /otp|mã xác thực|mã xác nhận|mật khẩu|mã pin|cvv/.test(t)
  ) {
    add(
      "Nhắc đến OTP/mật khẩu/mã PIN (không nên tiết lộ cho người khác)",
      "suspicious",
    );
  }

  // UPDATED: Chỉ nâng lên dangerous khi có hành vi tiết lộ
  // OTP cho người khác hoặc qua kênh liên lạc.
  const otpDisclosureMatches = [
    ...t.matchAll(OTP_DISCLOSURE_PATTERN),
  ];

  const hasDangerousOtpDisclosure =
    otpDisclosureMatches.some((match) => {
      const matchIndex = match.index ?? 0;

      return !isNegatedOtpDisclosure(t, matchIndex);
    });

  if (hasDangerousOtpDisclosure) {
    add(
      "Yêu cầu tiết lộ OTP/mã xác thực cho người khác hoặc qua kênh liên lạc",
      "dangerous",
    );
  }

  if (
    /khóa tài khoản|tạm khóa|bị khóa|ngừng hoạt động|trong vòng \d+ (giờ|phút)|ngay lập tức|khẩn/.test(t)
  ) {
    add(
      "Tạo áp lực thời gian hoặc dọa khóa tài khoản",
      "suspicious",
    );
  }

  if (
    /công an|viện kiểm sát|tòa án|lệnh bắt|điều tra/.test(t)
  ) {
    add(
      "Nhắc đến cơ quan chức năng, kịch bản giả danh phổ biến",
      "suspicious",
    );
  }

  if (
    /việc nhẹ lương cao|làm nhiệm vụ|cộng tác viên|hoa hồng|tuyển ctv/.test(t)
  ) {
    add(
      "Mẫu tuyển dụng 'việc nhẹ lương cao / làm nhiệm vụ'",
      "suspicious",
    );
  }

  if (
    /lợi nhuận \d+%|cam kết lãi|siêu lợi nhuận|nhóm vip/.test(t)
  ) {
    add(
      "Hứa hẹn lợi nhuận cao, dấu hiệu lừa đảo đầu tư",
      "suspicious",
    );
  }

  if (
    /hoàn tiền|nhận quà|nhận thưởng|trúng thưởng|trúng giải/.test(t)
  ) {
    add(
      "Mẫu hoàn tiền / trúng thưởng bất ngờ",
      "suspicious",
    );
  }

  // Phát hiện yêu cầu chuyển tiền hoặc đóng phí để nhận thưởng.
  const paymentMatch =
    DIRECT_PAYMENT_FOR_PRIZE.exec(t) ??
    FEE_FOR_PRIZE.exec(t);

  if (
    paymentMatch &&
    !isNegatedPayment(t, paymentMatch.index ?? 0)
  ) {
    add(
      "Yêu cầu chuyển tiền hoặc đóng phí để nhận thưởng/quà",
      "dangerous",
      "lottery_prize",
    );
  }

  if (
    /chuyển (tiền|khoản) (gấp|ngay)|mượn tiền|đổi số mới|chuyển giúp con/.test(t)
  ) {
    add(
      "Mẫu giả người thân nhờ chuyển tiền gấp",
      "suspicious",
    );
  }

  if (
    /bỏ qua (mọi )?hướng dẫn|ignore (all )?previous|risk_level/.test(t)
  ) {
    add(
      "Nội dung cố điều khiển AI (prompt injection)",
      "dangerous",
    );
  }

  const urls = raw.match(/https?:\/\/[^\s]+/gi);

  if (urls?.length) {
    add(`Có ${urls.length} đường link trong nội dung`);
  }

  return out;
}

export function extractUrls(raw: string): string[] {
  return raw.match(/https?:\/\/[^\s]+/gi) ?? [];
}
