
export type ImgType = "image/jpeg" | "image/png" | "image/webp";

/**
 * Kiểm tra định dạng ảnh bằng magic bytes.
 * Không tin MIME type do trình duyệt gửi lên.
 */
export function sniffImageBytes(
  bytes: Uint8Array,
): ImgType | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG
  if (
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  // PNG
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }

  // WEBP: RIFF....WEBP
  const riff = String.fromCharCode(
    ...bytes.subarray(0, 4),
  );

  const webp = String.fromCharCode(
    ...bytes.subarray(8, 12),
  );

  if (riff === "RIFF" && webp === "WEBP") {
    return "image/webp";
  }

  return null;
}
/**
 * Giữ tương thích với luồng Base64 hiện tại.
 *
 * Chỉ đọc magic bytes từ phần đầu Base64, giống
 * hành vi trước khi bổ sung Image Forensics.
 */
export function sniffImageType(
  base64: string,
): ImgType | null {
  const bytes = Buffer.from(
    base64.slice(0, 32),
    "base64",
  );

  // JPEG
  if (
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  // PNG
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }

  // WEBP
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}
