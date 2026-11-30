import { describe, expect, it } from "vitest";
import type { Analysis } from "@/lib/ai/schema";
import type { WebsiteFetchResult } from "@/lib/url/website-fetcher";
import {
  applyWebsiteTrustDecision,
  verifyWebsiteTrust,
} from "@/lib/url/website-trust-verifier";

function makeWebsite(overrides: Partial<WebsiteFetchResult> = {}): WebsiteFetchResult {
  return {
    status: "fetched",
    host: "www.facebook.com",
    finalHost: "www.facebook.com",
    httpStatus: 200,
    contentType: "text/html",
    title: "Facebook",
    description: null,
    text: "Welcome to Facebook",
    forms: [],
    redirects: 0,
    errorCode: null,
    ...overrides,
  };
}

function makeAnalysis(riskLevel: Analysis["risk_level"] = "dangerous"): Analysis {
  return {
    risk_level: riskLevel,
    confidence: 0.98,
    scam_type: "phishing_link",
    headline: "Có thể là website lừa đảo",
    reasons: ["Không thấy form đăng nhập hoặc OTP."],
    actions: ["Không mở website."],
    evidence_used: [],
    share_message: "Cẩn thận với website này.",
    limitations: "Chưa xác minh.",
  };
}

describe("P13.1 website trust verifier", () => {
  it("xác minh www.facebook.com qua HTTPS và HTTP 200", () => {
    const trust = verifyWebsiteTrust(
      "https://www.facebook.com",
      makeWebsite(),
    );
    expect(trust.status).toBe("verified_official");
    expect(trust.verifiedOfficial).toBe(true);
    expect(trust.brandName).toBe("Facebook");
    expect(trust.officialDomain).toBe("facebook.com");
  });

  it("xác minh domain gốc Google", () => {
    const trust = verifyWebsiteTrust(
      "https://www.google.com",
      makeWebsite({ host: "www.google.com", finalHost: "www.google.com", title: "Google" }),
    );
    expect(trust.verifiedOfficial).toBe(true);
    expect(trust.brandName).toBe("Google");
  });

  it("không xác minh domain giả có chứa chữ facebook", () => {
    const trust = verifyWebsiteTrust(
      "https://facebook.com.fake-login.example",
      makeWebsite({ host: "facebook.com.fake-login.example", finalHost: "facebook.com.fake-login.example" }),
    );
    expect(trust.status).toBe("unverified");
    expect(trust.verifiedOfficial).toBe(false);
  });

  it("đánh dấu khi domain Facebook redirect sang registrable domain khác", () => {
    const trust = verifyWebsiteTrust(
      "https://www.facebook.com",
      makeWebsite({ finalHost: "login-example.net", redirects: 1 }),
    );
    expect(trust.status).toBe("redirected_elsewhere");
    expect(trust.verifiedOfficial).toBe(false);
  });

  it("không xác minh HTTPS khi URL dùng HTTP", () => {
    const trust = verifyWebsiteTrust(
      "http://www.facebook.com",
      makeWebsite(),
    );
    expect(trust.status).toBe("official_domain_http");
    expect(trust.isOfficialDomain).toBe(true);
    expect(trust.secureConnection).toBe(false);
    expect(trust.verifiedOfficial).toBe(false);
  });

  it("không coi domain chính thức là đã xác minh khi fetch thất bại", () => {
    const trust = verifyWebsiteTrust(
      "https://www.facebook.com",
      makeWebsite({ status: "unavailable", httpStatus: null }),
    );
    expect(trust.status).toBe("official_domain_unavailable");
    expect(trust.isOfficialDomain).toBe(true);
    expect(trust.verifiedOfficial).toBe(false);
  });
});

describe("P13.1 verified-domain decision policy", () => {
  it("hạ false positive dangerous thành safe khi domain chính thức không có tín hiệu độc lập", () => {
    const trust = verifyWebsiteTrust(
      "https://www.facebook.com",
      makeWebsite(),
    );
    const result = applyWebsiteTrustDecision(
      makeAnalysis("dangerous"),
      trust,
      [],
    );
    expect(result.risk_level).toBe("safe");
    expect(result.scam_type).toBe("none");
    expect(result.headline).toContain("chính thức");
    expect(result.reasons.join(" ")).not.toContain("Không thấy form");
  });

  it("giữ mức suspicious nếu có tín hiệu đáng ngờ độc lập", () => {
    const trust = verifyWebsiteTrust(
      "https://www.facebook.com",
      makeWebsite(),
    );
    const result = applyWebsiteTrustDecision(
      makeAnalysis("dangerous"),
      trust,
      [{ text: "Biểu mẫu nhạy cảm gửi dữ liệu đến domain khác", level: "suspicious" }],
    );
    expect(result.risk_level).toBe("suspicious");
    expect(result.reasons[0]).toContain("domain khác");
  });

  it("không hạ dangerous khi Rule Engine có bằng chứng nguy hiểm", () => {
    const trust = verifyWebsiteTrust(
      "https://www.facebook.com",
      makeWebsite(),
    );
    const original = makeAnalysis("dangerous");
    const result = applyWebsiteTrustDecision(
      original,
      trust,
      [{ text: "Yêu cầu gửi OTP cho người khác", level: "dangerous" }],
    );
    expect(result).toBe(original);
  });

  it("không ghi đè kết quả của domain chưa xác minh", () => {
    const trust = verifyWebsiteTrust(
      "https://unknown-example-site.net",
      makeWebsite({ host: "unknown-example-site.net", finalHost: "unknown-example-site.net" }),
    );
    const original = makeAnalysis("dangerous");
    expect(applyWebsiteTrustDecision(original, trust, [])).toBe(original);
  });
});