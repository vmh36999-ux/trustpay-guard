/**
 * Che dữ liệu nhạy cảm trước khi gửi AI hoặc lưu trữ.
 *
 * Các loại dữ liệu được xử lý:
 * - Mật khẩu, password
 * - OTP, PIN, mã xác thực
 * - Số tài khoản ngân hàng có nhãn
 * - Số thẻ ngân hàng
 * - CCCD 12 chữ số
 * - Số điện thoại Việt Nam
 * - Email
 */

function maskDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  return `****${digits.slice(-4)}`;
}

function maskEmailLocal(local: string): string {
  if (local.length <= 1) {
    return "*";
  }

  return `${local[0]}${"*".repeat(local.length - 1)}`;
}

export function maskSensitive(input: string): string {
  if (!input) {
    return input;
  }

  let result = input;

  // 1. Che mật khẩu có nhãn.
  // Ví dụ: Password=Secret123
  //        Mật khẩu: DemoPass!123
  result = result.replace(
    /((?:mật\s*khẩu(?:\s*đăng\s*nhập)?|password|passwd|passcode)\s*(?:[:=]|\blà\b)\s*)([^\s,;]+)/giu,
    (_match, label: string) => `${label}[ĐÃ CHE]`,
  );

  // 2. Che OTP, PIN và mã xác thực.
  // Ví dụ: OTP: 123456
  //        Mã xác thực là 654321
  result = result.replace(
    /((?:\botp\b|\bpin\b|mã\s*(?:otp|xác\s*thực|xác\s*nhận|pin))(?:\s+của\s+bạn)?(?:\s+là)?\s*(?::|=|#|-)?\s*)(\d{4,8})(?!\d)/giu,
    (_match, label: string) => `${label}[MÃ]`,
  );

  // 3. Che email, chỉ giữ lại domain.
  // Ví dụ: example@gmail.com -> e******@gmail.com
  result = result.replace(
    /\b([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})\b/giu,
    (_match, local: string, domain: string) =>
      `${maskEmailLocal(local)}@${domain}`,
  );

  // 4. Che số tài khoản có nhãn.
  // Phải chạy trước CCCD vì STK có thể dài 12 chữ số.
  // Ví dụ: STK: 012345678901
  //        Số tài khoản: 1234 5678 9012
  result = result.replace(
    /((?:\bstk\b|số\s*tài\s*khoản|tài\s*khoản|bank\s*account|account\s*number)\s*(?::|=|-|\blà\b)?\s*)(\d(?:[\s.-]?\d){5,19})(?!\d)/giu,
    (_match, label: string, account: string) =>
      `${label}${maskDigits(account)}`,
  );

  // 5. Che số thẻ ngân hàng từ 13 đến 19 chữ số.
  // Hỗ trợ khoảng trắng và dấu gạch ngang.
  result = result.replace(
    /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/gu,
    (match) => maskDigits(match),
  );

  // 6. Che CCCD có 12 chữ số liên tiếp.
  result = result.replace(
    /(?<!\d)\d{12}(?!\d)/gu,
    "[CCCD]",
  );

  // 7. Che số điện thoại Việt Nam.
  // Hỗ trợ:
  // - 0912345678
  // - 090 123 4567
  // - +84912345678
  // - 0084 912345678
  // - 84912345678
  // - Số cố định bắt đầu bằng 02
  const vietnamPhonePattern =
    /(?<!\d)(?:\+84|0084|84)[ .-]?[35789](?:[ .-]?\d){8}(?!\d)|(?<!\d)0[35789](?:[ .-]?\d){8}(?!\d)|(?<!\d)02(?:[ .-]?\d){8,9}(?!\d)/gu;

  result = result.replace(
    vietnamPhonePattern,
    (match) => maskDigits(match),
  );

  return result;
}