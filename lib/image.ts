export type ImgType = "image/jpeg" | "image/png" | "image/webp";

/** Kiểm tra magic bytes thay vì tin Content-Type. */
export function sniffImageType(base64: string): ImgType | null {
  const b = Buffer.from(base64.slice(0, 32), "base64");
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}
