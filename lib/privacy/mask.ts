/** Che dữ liệu nhạy cảm trước khi gửi AI / lưu trữ. TODO(P9): bổ sung mẫu và test. */
export function maskSensitive(s: string) {
  return s
    .replace(/((?:otp|mã xác (?:thực|nhận)|mã pin)\D{0,15})\d{4,8}/gi, "$1[MÃ]")
    .replace(/\b\d{12}\b/g, "[CCCD]")
    .replace(/\b(?:\d[ -]?){13,19}\b/g, (m) => "****" + m.replace(/\D/g, "").slice(-4));
}
