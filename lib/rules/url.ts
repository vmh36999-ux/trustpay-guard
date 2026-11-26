
import { getDomain } from "tldts";
import { BRANDS } from "./brands";
import type { Signal } from "./text";

const SHORTENERS = [
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "cutt.ly",
  "s.id",
  "rb.gy",
  "is.gd",
];

const RISKY_TLDS = [
  "xyz",
  "top",
  "site",
  "online",
  "vip",
  "cc",
  "click",
  "icu",
  "shop",
];

// UPDATED: Cấu hình RDAP cache.
const RDAP_TIMEOUT_MS = 3_000;
const RDAP_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const RDAP_NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const RDAP_CACHE_MAX_ENTRIES = 500;
const DAY_MS = 86_400_000;

type RdapCacheEntry = {
  registrationTime: number | null;
  expiresAt: number;
};

// UPDATED: Cache kết quả RDAP trong memory.
const rdapCache = new Map<string, RdapCacheEntry>();

// UPDATED: Chống gọi RDAP đồng thời cho cùng một domain.
const rdapInFlight = new Map<
  string,
  Promise<number | null | undefined>
>();

function normalizeIdentifier(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from(
    { length: a.length + 1 },
    (_, i) => [i, ...Array(b.length).fill(0)],
  );

  for (let j = 0; j <= b.length; j++) {
    dp[0][j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] +
        (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }

  return dp[a.length][b.length];
}

/**
 * Xác định hostname có thuộc domain chính thức hay không.
 * Chấp nhận subdomain nhưng không chấp nhận domain giả có hậu tố.
 */
export function isOfficialBrandDomain(host: string): boolean {
  const hostname = host.toLowerCase().replace(/\.$/, "");

  return BRANDS.some((brand) =>
    brand.domains.some((domain) => {
      const officialDomain = domain.toLowerCase();

      return (
        hostname === officialDomain ||
        hostname.endsWith(`.${officialDomain}`)
      );
    }),
  );
}

/**
 * Kiểm tra hostname có dấu hiệu sử dụng tên thương hiệu.
 */
function findImitatedBrand(host: string): string | null {
  const labels = host
    .toLowerCase()
    .split(".")
    .map(normalizeIdentifier)
    .filter(Boolean);

  const tokens = host
    .toLowerCase()
    .split(/[.-]/)
    .filter(Boolean);

  for (const brand of BRANDS) {
    const identifiers = [
      brand.name,
      ...(brand.aliases ?? []),
    ]
      .map(normalizeIdentifier)
      .filter(Boolean);

    for (const identifier of identifiers) {
      if (
        labels.some((label) => label === identifier) ||
        tokens.includes(identifier)
      ) {
        return brand.name;
      }

      if (
        identifier.length >= 5 &&
        labels.some((label) => label.includes(identifier))
      ) {
        return brand.name;
      }

      if (identifier.length >= 6) {
        const typoMatch = labels.some((label) => {
          if (Math.abs(label.length - identifier.length) > 1) {
            return false;
          }

          return levenshtein(label, identifier) === 1;
        });

        if (typoMatch) {
          return brand.name;
        }
      }
    }
  }

  return null;
}

/** Phân tích chuỗi URL, không tải nội dung để tránh SSRF. */
export function urlStaticSignals(input: string): Signal[] {
  const signals: Signal[] = [];

  let url: URL;

  try {
    url = new URL(
      /^https?:\/\//i.test(input) ? input : `https://${input}`,
    );
  } catch {
    return [
      {
        text: "Đường link không hợp lệ",
        level: "suspicious",
      },
    ];
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const parts = host.split(".");
  const tld = parts[parts.length - 1];

  if (host.startsWith("xn--") || host.includes(".xn--")) {
    signals.push({
      text: "Tên miền sử dụng Punycode, cần kiểm tra kỹ tên miền gốc",
      level: "suspicious",
    });
  }

  const lastTwoLabels = parts.slice(-2).join(".");

  if (SHORTENERS.includes(lastTwoLabels)) {
    signals.push({
      text: "Link rút gọn, cần kiểm tra đích đến thật",
      level: "suspicious",
    });
  }

  if (RISKY_TLDS.includes(tld)) {
    signals.push({
      text: `Tên miền sử dụng đuôi .${tld} cần được xác minh`,
      level: "suspicious",
    });
  }

  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    signals.push({
      text: "Link sử dụng địa chỉ IP thay vì tên miền",
      level: "suspicious",
    });
  }

  if (url.protocol !== "https:") {
    signals.push({
      text: "Website không sử dụng HTTPS",
      level: "suspicious",
    });
  }

  if (isOfficialBrandDomain(host)) {
    const brand = BRANDS.find((item) =>
      item.domains.some((domain) => {
        const officialDomain = domain.toLowerCase();

        return (
          host === officialDomain ||
          host.endsWith(`.${officialDomain}`)
        );
      }),
    );

    if (brand) {
      signals.push({
        text: `Thuộc tên miền chính thức của ${brand.name}`,
      });
    }

    return signals;
  }

  const imitatedBrand = findImitatedBrand(host);

  if (imitatedBrand) {
    signals.push({
      text: `Tên miền có dấu hiệu giả mạo thương hiệu ${imitatedBrand}, không thuộc danh sách domain chính thức`,
      level: "suspicious",
    });
  }

  return signals;
}

// UPDATED: Lấy domain đăng ký bằng Public Suffix List.
function registrableDomainFromInput(input: string): string | null {
  try {
    const url = new URL(
      /^https?:\/\//i.test(input) ? input : `https://${input}`,
    );

    return getDomain(url.hostname) ?? null;
  } catch {
    return null;
  }
}

// UPDATED: Đọc cache và cập nhật thứ tự LRU.
function getCachedRegistrationTime(
  domain: string,
): number | null | undefined {
  const entry = rdapCache.get(domain);

  if (!entry) {
    return undefined;
  }

  if (entry.expiresAt <= Date.now()) {
    rdapCache.delete(domain);
    return undefined;
  }

  // Đưa entry vừa truy cập về cuối Map.
  rdapCache.delete(domain);
  rdapCache.set(domain, entry);

  return entry.registrationTime;
}

// UPDATED: Ghi cache có giới hạn số lượng domain.
function setRdapCache(
  domain: string,
  registrationTime: number | null,
): void {
  if (rdapCache.has(domain)) {
    rdapCache.delete(domain);
  }

  while (rdapCache.size >= RDAP_CACHE_MAX_ENTRIES) {
    const oldestDomain = rdapCache.keys().next().value;

    if (oldestDomain === undefined) {
      break;
    }

    rdapCache.delete(oldestDomain);
  }

  const ttl =
    registrationTime === null
      ? RDAP_NEGATIVE_CACHE_TTL_MS
      : RDAP_CACHE_TTL_MS;

  rdapCache.set(domain, {
    registrationTime,
    expiresAt: Date.now() + ttl,
  });
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

/**
 * Gọi RDAP.
 *
 * undefined: lỗi tạm thời, không cache.
 * null: không có registration date, có thể cache ngắn hạn.
 * number: timestamp đăng ký domain.
 */
async function fetchRegistrationTime(
  domain: string,
): Promise<number | null | undefined> {
  try {
    const response = await fetch(
      `https://rdap.org/domain/${encodeURIComponent(domain)}`,
      {
        headers: {
          Accept: "application/rdap+json, application/json",
        },
        signal: AbortSignal.timeout(RDAP_TIMEOUT_MS),
      },
    );

    // 404: không tìm thấy domain trong RDAP.
    if (response.status === 404) {
      return null;
    }

    // Không cache rate limit, server error hoặc lỗi HTTP khác.
    if (!response.ok) {
      return undefined;
    }

    const payload: unknown = await response.json();

    if (!isRecord(payload) || !Array.isArray(payload.events)) {
      return undefined;
    }

    const registrationEvent = payload.events.find(
      (event: unknown) =>
        isRecord(event) &&
        event.eventAction === "registration",
    );

    if (!isRecord(registrationEvent)) {
      return null;
    }

    if (typeof registrationEvent.eventDate !== "string") {
      return null;
    }

    const registrationTime = Date.parse(
      registrationEvent.eventDate,
    );

    if (!Number.isFinite(registrationTime)) {
      return undefined;
    }

    return registrationTime;
  } catch {
    // Timeout, network error hoặc JSON không hợp lệ:
    // bỏ qua và không cache lỗi tạm thời.
    return undefined;
  }
}

// UPDATED: Lấy registration time có cache và deduplication.
async function getRegistrationTime(
  domain: string,
): Promise<number | null> {
  const cached = getCachedRegistrationTime(domain);

  if (cached !== undefined) {
    return cached;
  }

  const existingRequest = rdapInFlight.get(domain);

  if (existingRequest) {
    return (await existingRequest) ?? null;
  }

  const request = fetchRegistrationTime(domain);

  rdapInFlight.set(domain, request);

  try {
    const registrationTime = await request;

    // Chỉ cache kết quả hợp lệ, không cache lỗi tạm thời.
    if (registrationTime !== undefined) {
      setRdapCache(domain, registrationTime);
    }

    return registrationTime ?? null;
  } finally {
    if (rdapInFlight.get(domain) === request) {
      rdapInFlight.delete(domain);
    }
  }
}

/** Tuổi tên miền qua RDAP, có cache và giới hạn thời gian. */
export async function domainAgeSignals(
  input: string,
): Promise<Signal[]> {
  const domain = registrableDomainFromInput(input);

  // IP, localhost hoặc hostname không có domain đăng ký hợp lệ.
  if (!domain) {
    return [];
  }

  const registrationTime = await getRegistrationTime(domain);

  if (registrationTime === null) {
    return [];
  }

  const days = Math.floor(
    (Date.now() - registrationTime) / DAY_MS,
  );

  // Không sử dụng ngày đăng ký trong tương lai.
  if (days < 0) {
    return [];
  }

  if (days < 30) {
    return [
      {
        text: `Tên miền mới đăng ký khoảng ${days} ngày trước`,
        level: "suspicious",
      },
    ];
  }

  return [];
}

export async function urlSignals(input: string): Promise<Signal[]> {
  return [
    ...urlStaticSignals(input),
    ...(await domainAgeSignals(input)),
  ];
}
