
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

// UPDATED: Tránh cảnh báo nguy hiểm với câu phủ định/cảnh báo.
function isNegatedPayment(text: string, matchIndex: number): boolean {
  const prefix = text.slice(
    Math.max(0, matchIndex - 40),
    matchIndex,
  );

  return /(?:^|[\s,;:.!?])(?:không|đừng|chớ)(?:\s+\S+){0,2}\s*$/u.test(
    prefix,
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

  if (
    /otp|mã xác thực|mã xác nhận|mật khẩu|mã pin|cvv/.test(t)
  ) {
    add(
      "Nhắc đến OTP/mật khẩu/mã PIN (không ai chính danh được hỏi những thứ này)",
      "suspicious",
    );
  }

  if (
    /(cung cấp|gửi|đọc|nhập|chia sẻ)[^.]{0,30}(otp|mật khẩu|mã pin|cvv)/.test(t)
  ) {
    add(
      "Yêu cầu bạn cung cấp OTP/mật khẩu/mã PIN",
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

  if (/công an|viện kiểm sát|tòa án|lệnh bắt|điều tra/.test(t)) {
    add(
      "Nhắc đến cơ quan chức năng, kịch bản giả danh phổ biến",
      "suspicious",
    );
  }

  if (/việc nhẹ lương cao|làm nhiệm vụ|cộng tác viên|hoa hồng|tuyển ctv/.test(t)) {
    add(
      "Mẫu tuyển dụng 'việc nhẹ lương cao / làm nhiệm vụ'",
      "suspicious",
    );
  }

  if (/lợi nhuận \d+%|cam kết lãi|siêu lợi nhuận|nhóm vip/.test(t)) {
    add(
      "Hứa hẹn lợi nhuận cao, dấu hiệu lừa đảo đầu tư",
      "suspicious",
    );
  }

  if (/hoàn tiền|nhận quà|nhận thưởng|trúng thưởng|trúng giải/.test(t)) {
    add(
      "Mẫu hoàn tiền / trúng thưởng bất ngờ",
      "suspicious",
    );
  }

  // UPDATED: Cùng lúc có hành vi yêu cầu thanh toán và mục đích nhận thưởng.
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

  if (/chuyển (tiền|khoản) (gấp|ngay)|mượn tiền|đổi số mới|chuyển giúp con/.test(t)) {
    add(
      "Mẫu giả người thân nhờ chuyển tiền gấp",
      "suspicious",
    );
  }

  if (/bỏ qua (mọi )?hướng dẫn|ignore (all )?previous|risk_level/.test(t)) {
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
