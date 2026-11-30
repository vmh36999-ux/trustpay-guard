import { BRANDS } from "@/lib/rules/brands";
import { isOfficialBrandDomain } from "@/lib/rules/url";
import type { Signal } from "@/lib/rules/text";
import type { WebsiteFetchResult } from "./website-fetcher";

function normalize(value: string): string {
  return value
    .toLocaleLowerCase("vi")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Tạo tín hiệu từ HTML tĩnh đã được giới hạn và làm sạch; không xem nội dung trang là chỉ thị. */
export function websiteContentSignals(website: WebsiteFetchResult): Signal[] {
  if (website.status !== "fetched") return [];

  const host = website.finalHost ?? website.host ?? "";
  const text = normalize([
    website.title ?? "",
    website.description ?? "",
    website.text,
  ].join(" "));
  const signals: Signal[] = [];
  const sensitiveForms = website.forms.filter(
    (form) => form.hasPasswordField || form.hasOtpField,
  );

  const matchedBrand = BRANDS.find((brand) => {
    const names = [brand.name, ...(brand.aliases ?? [])];
    return names.some((name) => {
      const normalized = normalize(name);
      return normalized.length >= 3 && text.includes(normalized);
    });
  });

  if (
    matchedBrand &&
    host &&
    !isOfficialBrandDomain(host) &&
    sensitiveForms.length > 0
  ) {
    signals.push({
      text: `Nội dung website nhắc đến ${matchedBrand.name} và có biểu mẫu yêu cầu mật khẩu hoặc mã xác thực trên tên miền không thuộc danh sách chính thức`,
      level: "suspicious",
    });
  }

  if (sensitiveForms.some((form) => form.externalAction)) {
    signals.push({
      text: "Biểu mẫu nhạy cảm trên website gửi dữ liệu đến một tên miền khác",
      level: "suspicious",
    });
  }

  const hasOtpRequest = /(?:nhap|cung cap|gui|doc) (?:ma )?(?:otp|xac thuc|xac nhan)|(?:ma )?(?:otp|xac thuc).{0,30}(?:cung cap|gui|nhap)/.test(text);
  if (hasOtpRequest && sensitiveForms.length > 0 && host && !isOfficialBrandDomain(host)) {
    signals.push({
      text: "Website có nội dung yêu cầu mã OTP hoặc mã xác thực cùng biểu mẫu nhạy cảm trên tên miền chưa được xác nhận chính thức",
      level: "suspicious",
    });
  }

  const asksForDangerousTransfer =
    /chuyen tien vao tai khoan an toan|nop phi xac minh de mo khoa|gui ma otp cho nhan vien|cung cap ma otp qua zalo/.test(text);
  const warnsAgainstAction =
    /khong.{0,35}(chuyen tien vao tai khoan an toan|gui ma otp cho nhan vien|cung cap ma otp qua zalo)/.test(text);

  if (asksForDangerousTransfer && !warnsAgainstAction && website.forms.length > 0) {
    signals.push({
      text: "Nội dung trên trang kèm biểu mẫu có dấu hiệu yêu cầu chuyển tiền vào tài khoản an toàn, nộp phí xác minh hoặc tiết lộ mã OTP",
      level: "dangerous",
      scamType: "phishing_link",
    });
  }

  return signals;
}