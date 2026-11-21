import { BRANDS } from "./brands";
import type { Signal } from "./text";

const SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "cutt.ly", "s.id", "rb.gy", "is.gd"];
const RISKY_TLDS = ["xyz", "top", "site", "online", "vip", "cc", "click", "icu", "shop"];

export function levenshtein(a: string, b: string) {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** Phân tích CHUỖI url (không tải nội dung → tránh SSRF). */
export function urlStaticSignals(input: string): Signal[] {
  const sig: Signal[] = [];
  let u: URL;
  try {
    u = new URL(input.startsWith("http") ? input : `https://${input}`);
  } catch {
    return [{ text: "Đường link không hợp lệ", level: "suspicious" }];
  }
  const host = u.hostname.toLowerCase();
  const parts = host.split(".");
  const tld = parts[parts.length - 1];
  const base = parts.slice(-2).join(".");

  if (host.startsWith("xn--") || host.includes(".xn--"))
    sig.push({ text: "Tên miền dùng ký tự lạ (punycode), thường để giả mạo", level: "dangerous" });
  if (SHORTENERS.includes(base)) sig.push({ text: "Link rút gọn, che giấu đích đến thật", level: "suspicious" });
  if (RISKY_TLDS.includes(tld)) sig.push({ text: `Đuôi tên miền .${tld} hay bị lạm dụng`, level: "suspicious" });
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host))
    sig.push({ text: "Link dùng địa chỉ IP thay vì tên miền", level: "dangerous" });
  if (u.protocol !== "https:") sig.push({ text: "Không dùng HTTPS", level: "suspicious" });

  for (const b of BRANDS) {
    const official = b.domains.some((d) => host === d || host.endsWith("." + d));
    if (official) {
      sig.push({ text: `Thuộc tên miền chính thức của ${b.name}` });
      continue;
    }
    const label = host.replace(/\.[^.]+$/, "").replace(/[.-]/g, "");
    const key = b.name.toLowerCase().replace(/\s/g, "");
    if (label.includes(key) || (key.length >= 5 && levenshtein(label, key) <= 2))
      sig.push({
        text: `Tên miền giống thương hiệu ${b.name} nhưng KHÔNG phải tên miền chính thức`,
        level: "dangerous",
      });
  }
  return sig;
}

/** Tuổi tên miền qua RDAP. TODO(P3): cân nhắc cache kết quả. */
export async function domainAgeSignals(input: string): Promise<Signal[]> {
  try {
    const u = new URL(input.startsWith("http") ? input : `https://${input}`);
    const base = u.hostname.split(".").slice(-2).join(".");
    const r = await fetch(`https://rdap.org/domain/${base}`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return [];
    const j = await r.json();
    const reg = j.events?.find((e: { eventAction: string }) => e.eventAction === "registration")?.eventDate;
    if (!reg) return [];
    const days = (Date.now() - new Date(reg).getTime()) / 86_400_000;
    if (days < 30)
      return [{ text: `Tên miền mới đăng ký khoảng ${Math.round(days)} ngày trước`, level: "suspicious" }];
  } catch {
    /* bỏ qua, không chặn luồng chính */
  }
  return [];
}

export async function urlSignals(input: string): Promise<Signal[]> {
  return [...urlStaticSignals(input), ...(await domainAgeSignals(input))];
}
