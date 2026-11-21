export type Signal = { text: string; level?: "suspicious" | "dangerous" };

export function textSignals(raw: string): Signal[] {
  const t = raw.toLowerCase();
  const out: Signal[] = [];
  const add = (text: string, level?: Signal["level"]) => out.push({ text, level });

  if (/\botp\b|mã xác thực|mã xác nhận|mật khẩu|mã pin|cvv/.test(t))
    add("Nhắc đến OTP/mật khẩu/mã PIN (không ai chính danh được hỏi những thứ này)", "suspicious");
  if (/(cung cấp|gửi|đọc|nhập|chia sẻ)[^.]{0,30}(otp|mật khẩu|mã pin|cvv)/.test(t))
    add("Yêu cầu bạn cung cấp OTP/mật khẩu/mã PIN", "dangerous");
  if (/khóa tài khoản|tạm khóa|bị khóa|ngừng hoạt động|trong vòng \d+ (giờ|phút)|ngay lập tức|khẩn/.test(t))
    add("Tạo áp lực thời gian hoặc dọa khóa tài khoản", "suspicious");
  if (/công an|viện kiểm sát|tòa án|lệnh bắt|điều tra/.test(t))
    add("Nhắc đến cơ quan chức năng, kịch bản giả danh phổ biến", "suspicious");
  if (/việc nhẹ lương cao|làm nhiệm vụ|cộng tác viên|hoa hồng|tuyển ctv/.test(t))
    add("Mẫu tuyển dụng 'việc nhẹ lương cao / làm nhiệm vụ'", "suspicious");
  if (/lợi nhuận \d+%|cam kết lãi|siêu lợi nhuận|nhóm vip/.test(t))
    add("Hứa hẹn lợi nhuận cao, dấu hiệu lừa đảo đầu tư", "suspicious");
  if (/hoàn tiền|nhận quà|trúng thưởng|trúng giải/.test(t))
    add("Mẫu hoàn tiền / trúng thưởng bất ngờ", "suspicious");
  if (/chuyển (tiền|khoản) (gấp|ngay)|mượn tiền|đổi số mới|chuyển giúp con/.test(t))
    add("Mẫu giả người thân nhờ chuyển tiền gấp", "suspicious");
  if (/bỏ qua (mọi )?hướng dẫn|ignore (all )?previous|risk_level/.test(t))
    add("Nội dung cố điều khiển AI (prompt injection)", "dangerous");

  const urls = raw.match(/https?:\/\/[^\s]+/gi);
  if (urls?.length) add(`Có ${urls.length} đường link trong nội dung`);
  return out;
}

export function extractUrls(raw: string): string[] {
  return raw.match(/https?:\/\/[^\s]+/gi) ?? [];
}
