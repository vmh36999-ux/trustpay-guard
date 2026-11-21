import crypto from "crypto";
import type { Signal } from "./text";

export type TargetType = "account" | "phone" | "url";

export function normalize(type: TargetType, v: string) {
  if (type === "url") return v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return v.replace(/[\s.\-]/g, "").replace(/^\+84/, "0");
}

export function hashTarget(type: TargetType, v: string) {
  return crypto
    .createHash("sha256")
    .update(`${process.env.ACCOUNT_HASH_SALT ?? ""}:${type}:${normalize(type, v)}`)
    .digest("hex");
}

export const hint = (type: TargetType, v: string) =>
  type === "url" ? normalize("url", v) : "****" + normalize(type, v).slice(-4);

export function reportSignals(reporters: number): Signal[] {
  if (reporters >= 3) return [{ text: `Đã có ${reporters} người khác nhau báo cáo đối tượng này`, level: "dangerous" }];
  if (reporters >= 1) return [{ text: `Có ${reporters} báo cáo từ cộng đồng về đối tượng này`, level: "suspicious" }];
  return [{ text: "Chưa có báo cáo nào (không đồng nghĩa là an toàn)" }];
}
