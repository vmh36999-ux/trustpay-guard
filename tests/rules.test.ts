import { describe, it, expect } from "vitest";
import { textSignals } from "@/lib/rules/text";
import { urlStaticSignals } from "@/lib/rules/url";
import { maskSensitive } from "@/lib/privacy/mask";
import { hashTarget, normalize } from "@/lib/rules/account";
import { AnalysisSchema } from "@/lib/ai/schema";
import { enforceFloor } from "@/lib/ai/guardrail";

describe("textSignals", () => {
  it("bắt yêu cầu cung cấp OTP", () => {
    const s = textSignals("Vui lòng cung cấp mã OTP để xác nhận");
    expect(s.some((x) => x.level === "dangerous")).toBe(true);
  });
  it("tin giao hàng bình thường không có dấu hiệu cứng", () => {
    const s = textSignals("Đơn hàng của bạn đã giao thành công. Cảm ơn bạn.");
    expect(s.filter((x) => x.level)).toHaveLength(0);
  });
});

describe("urlStaticSignals", () => {
  it("phát hiện tên miền giả thương hiệu", () => {
    const s = urlStaticSignals("http://vcb-xacthuc.top");
    expect(s.some((x) => x.text.includes("KHÔNG phải tên miền chính thức") || x.level)).toBe(true);
  });
  it("nhận ra tên miền chính thức", () => {
    const s = urlStaticSignals("https://www.vietcombank.com.vn/vi");
    expect(s.some((x) => x.text.includes("chính thức"))).toBe(true);
    expect(s.some((x) => x.level === "dangerous")).toBe(false);
  });
  it("phát hiện IP", () => {
    expect(urlStaticSignals("http://192.168.1.10/login").some((x) => x.level === "dangerous")).toBe(true);
  });
});

describe("maskSensitive", () => {
  it("che OTP, CCCD, số thẻ", () => {
    expect(maskSensitive("OTP của bạn là 482913")).toContain("[MÃ]");
    expect(maskSensitive("CCCD 012345678901")).toContain("[CCCD]");
    expect(maskSensitive("thẻ 4111 1111 1111 1111")).toContain("****1111");
  });
});

describe("account hashing", () => {
  it("chuẩn hóa cho ra cùng hash", () => {
    expect(normalize("phone", "+84 912.345.678")).toBe("0912345678");
    expect(hashTarget("phone", "+84912345678")).toBe(hashTarget("phone", "0912 345 678"));
  });
});

describe("schema & guardrail", () => {
  const base = {
    risk_level: "safe", confidence: 0.9, scam_type: "none", headline: "ok",
    reasons: ["a"], actions: ["b"], evidence_used: [], share_message: "x", limitations: "y",
  };
  it("từ chối JSON sai", () => {
    expect(AnalysisSchema.safeParse({ ...base, risk_level: "weird" }).success).toBe(false);
  });
  it("không cho AI hạ dưới mức nguy hiểm khi có bằng chứng cứng", () => {
    const a = AnalysisSchema.parse(base);
    expect(enforceFloor(a, [{ text: "x", level: "dangerous" }]).risk_level).toBe("dangerous");
  });
});
