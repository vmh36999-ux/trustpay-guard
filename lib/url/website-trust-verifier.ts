import { getDomain } from "tldts";
import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";
import { BRANDS } from "@/lib/rules/brands";
import type { WebsiteFetchResult } from "./website-fetcher";

export type WebsiteTrustStatus =
  | "verified_official"
  | "official_domain_http"
  | "official_domain_unavailable"
  | "redirected_elsewhere"
  | "unverified";

export type WebsiteTrustResult = {
  status: WebsiteTrustStatus;
  requestedHost: string | null;
  finalHost: string | null;
  brandName: string | null;
  officialDomain: string | null;
  isOfficialDomain: boolean;
  secureConnection: boolean;
  verifiedOfficial: boolean;
  message: string;
};

function parseInput(input: string): URL | null {
  try {
    const candidate = /^https?:\/\//i.test(input.trim())
      ? input.trim()
      : `https://${input.trim()}`;
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url;
  } catch {
    return null;
  }
}

function cleanHost(host: string | null | undefined): string | null {
  if (!host) return null;
  return host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

function registrableDomain(host: string | null): string | null {
  if (!host) return null;
  return getDomain(host) ?? null;
}

function brandForHost(host: string | null): { name: string; domain: string } | null {
  const root = registrableDomain(host);
  if (!root) return null;

  for (const brand of BRANDS) {
    const matched = brand.domains.find(
      (domain) => domain.toLowerCase() === root,
    );
    if (matched) return { name: brand.name, domain: matched.toLowerCase() };
  }

  return null;
}

/**
 * Xac minh ten mien theo danh sach domain chinh thuc duoc quan ly trong brands.ts.
 * `verifiedOfficial` chi true khi: domain goc khop allowlist, HTTPS duoc dung,
 * HTML duoc tai thanh cong va redirect khong roi khoi registrable domain do.
 */
export function verifyWebsiteTrust(
  input: string,
  website: WebsiteFetchResult,
): WebsiteTrustResult {
  const parsed = parseInput(input);
  const requestedHost = cleanHost(parsed?.hostname);
  const finalHost = cleanHost(website.finalHost);
  const requestedBrand = brandForHost(requestedHost);
  const requestedRoot = registrableDomain(requestedHost);
  const finalRoot = registrableDomain(finalHost);
  const secureConnection = parsed?.protocol === "https:";
  const redirectedAway =
    website.redirects > 0 &&
    !!requestedRoot &&
    !!finalRoot &&
    requestedRoot !== finalRoot;

  if (redirectedAway) {
    return {
      status: "redirected_elsewhere",
      requestedHost,
      finalHost,
      brandName: requestedBrand?.name ?? null,
      officialDomain: requestedBrand?.domain ?? null,
      isOfficialDomain: !!requestedBrand,
      secureConnection,
      verifiedOfficial: false,
      message: requestedBrand
        ? `Tên miền ban đầu thuộc danh sách chính thức của ${requestedBrand.name}, nhưng website đã chuyển hướng sang tên miền khác (${finalRoot}). Chưa thể xác minh đích cuối.`
        : `Website đã chuyển hướng sang tên miền khác (${finalRoot ?? "không xác định"}); chưa xác minh được đích cuối.`,
    };
  }

  if (requestedBrand) {
    if (!secureConnection) {
      return {
        status: "official_domain_http",
        requestedHost,
        finalHost,
        brandName: requestedBrand.name,
        officialDomain: requestedBrand.domain,
        isOfficialDomain: true,
        secureConnection: false,
        verifiedOfficial: false,
        message: `Tên miền thuộc danh sách chính thức của ${requestedBrand.name}, nhưng URL sử dụng HTTP thay vì HTTPS nên chưa xác minh được kết nối an toàn.`,
      };
    }

    const fetchedSuccessfully =
      website.status === "fetched" &&
      website.httpStatus !== null &&
      website.httpStatus >= 200 &&
      website.httpStatus < 300 &&
      !!finalRoot &&
      finalRoot === requestedRoot;

    if (!fetchedSuccessfully) {
      return {
        status: "official_domain_unavailable",
        requestedHost,
        finalHost,
        brandName: requestedBrand.name,
        officialDomain: requestedBrand.domain,
        isOfficialDomain: true,
        secureConnection: true,
        verifiedOfficial: false,
        message: `Tên miền khớp danh sách chính thức của ${requestedBrand.name}, nhưng chưa tải/xác minh được trang qua HTTPS tại thời điểm kiểm tra.`,
      };
    }

    return {
      status: "verified_official",
      requestedHost,
      finalHost,
      brandName: requestedBrand.name,
      officialDomain: requestedBrand.domain,
      isOfficialDomain: true,
      secureConnection: true,
      verifiedOfficial: true,
      message: `Tên miền ${requestedBrand.domain} khớp danh sách chính thức của ${requestedBrand.name}; trang phản hồi qua HTTPS thành công.`,
    };
  }

  return {
    status: "unverified",
    requestedHost,
    finalHost,
    brandName: null,
    officialDomain: null,
    isOfficialDomain: false,
    secureConnection,
    verifiedOfficial: false,
    message: "Chưa xác minh được tên miền này thuộc tổ chức chính thức nào. Điều đó không đồng nghĩa website là lừa đảo hoặc an toàn.",
  };
}

/**
 * Chinh sach ket qua deterministic cho domain chinh thuc.
 * - Tin hieu dangerous tu Rule Engine duoc giu nguyen (pipeline da enforceFloor).
 * - Tin hieu suspicious khong bi bo qua; AI dangerous khong co bang chung cung bi ha cap.
 * - Neu khong co tin hieu canh bao doc lap, loai bo false positive do AI tu suy dien.
 */
export function applyWebsiteTrustDecision(
  analysis: Analysis,
  trust: WebsiteTrustResult,
  signals: Signal[],
): Analysis {
  if (!trust.verifiedOfficial || !trust.brandName || !trust.officialDomain) {
    return analysis;
  }

  const dangerousSignals = signals.filter((signal) => signal.level === "dangerous");
  if (dangerousSignals.length > 0) {
    return analysis;
  }

  const suspiciousSignals = signals.filter((signal) => signal.level === "suspicious");
  const baseEvidence = `Tên miền ${trust.officialDomain} khớp danh sách chính thức của ${trust.brandName}.`;

  if (suspiciousSignals.length > 0) {
    const reasons = [
      ...new Set([
        ...suspiciousSignals.map((signal) => signal.text),
        baseEvidence,
      ]),
    ].slice(0, 5);

    return {
      ...analysis,
      risk_level: "suspicious",
      confidence: Math.min(analysis.confidence, 0.75),
      headline: "Tên miền chính thức nhưng có dấu hiệu cần kiểm tra",
      reasons,
      actions: [
        "Tạm dừng thao tác nhạy cảm và kiểm tra dấu hiệu được nêu trước khi tiếp tục.",
        "Không chia sẻ OTP, mật khẩu hoặc mã xác thực cho người khác.",
      ],
      evidence_used: [
        ...new Set([baseEvidence, ...suspiciousSignals.map((signal) => signal.text)]),
      ].slice(0, 10),
      limitations: "Đã xác minh tên miền, nhưng vẫn có tín hiệu cần xem xét trong lần kiểm tra này; không xác minh mọi nội dung bên trong website.",
    };
  }

  return {
    ...analysis,
    risk_level: "safe",
    confidence: Math.max(analysis.confidence, 0.9),
    scam_type: "none",
    headline: "Tên miền chính thức đã được xác minh",
    reasons: [
      baseEvidence,
      "Kết nối HTTPS tải HTML thành công.",
      "Không phát hiện tín hiệu đáng ngờ hoặc nguy hiểm độc lập từ Rule Engine.",
    ],
    actions: [
      "Chỉ đăng nhập khi bạn chủ động truy cập đúng tên miền chính thức.",
      "Không chia sẻ OTP, mật khẩu hoặc mã xác thực cho bất kỳ ai.",
    ],
    evidence_used: [
      baseEvidence,
      "Kết nối HTTPS và phản hồi HTML thành công.",
      "Không có tín hiệu suspicious/dangerous từ Rule Engine.",
    ],
    share_message: `Tên miền ${trust.officialDomain} thuộc danh sách chính thức của ${trust.brandName} và đã phản hồi qua HTTPS. Vẫn cần cảnh giác với nội dung, tin nhắn và liên kết do người dùng khác chia sẻ bên trong website.`,
    limitations: "Chỉ xác minh tên miền và phản hồi HTTPS/HTML; không chứng minh mọi bài đăng, tin nhắn, tài khoản hoặc liên kết bên trong website đều an toàn.",
  };
}