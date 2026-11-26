
"use client";

import { shrinkPlan } from "@/lib/imageMath";

export type ImageErrorCode =
  | "HEIC"
  | "TYPE"
  | "RAW_TOO_BIG"
  | "DECODE"
  | "STILL_TOO_BIG";

export class ImageError extends Error {
  constructor(
    readonly code: ImageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ImageError";
  }
}

const ALLOWED = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

const MAX_RAW_BYTES = 20 * 1024 * 1024;

// Base64 không có prefix data:image/...
export const MAX_B64_CHARS = 1_500_000;

function checkFile(file: File): void {
  const name = file.name.toLowerCase();

  // HEIC cần thông báo riêng.
  if (
    /image\/hei[cf]/.test(file.type) ||
    /\.(heic|heif)$/.test(name)
  ) {
    throw new ImageError(
      "HEIC",
      "Ảnh định dạng HEIC chưa được hỗ trợ. Hãy chụp màn hình tin nhắn hoặc chọn ảnh JPEG/PNG.",
    );
  }

  const allowedByExtension =
    /\.(jpe?g|png|webp)$/.test(name);

  const allowedByType =
    ALLOWED.includes(file.type);

  // Một số thiết bị Android không trả MIME type.
  const valid =
    allowedByType ||
    (file.type === "" && allowedByExtension);

  if (!valid) {
    throw new ImageError(
      "TYPE",
      "Chỉ nhận ảnh PNG, JPEG hoặc WebP.",
    );
  }

  if (file.size > MAX_RAW_BYTES) {
    throw new ImageError(
      "RAW_TOO_BIG",
      "Ảnh quá lớn (trên 20 MB). Hãy chọn ảnh nhỏ hơn.",
    );
  }
}

/**
 * Nén ảnh phía trình duyệt.
 *
 * Đầu vào:
 * - File PNG, JPEG hoặc WebP.
 *
 * Đầu ra:
 * - Base64 JPEG, không có tiền tố data URL.
 *
 * Qwen3 hiện là model text-only.
 * Ảnh sau này sẽ được server OCR bằng Tesseract.
 */
export async function compressImage(
  file: File,
  maxSide = 1600,
  quality = 0.8,
): Promise<string> {
  checkFile(file);

  let bitmap: ImageBitmap;

  try {
    // Tôn trọng chiều ảnh từ EXIF.
    bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
  } catch {
    throw new ImageError(
      "DECODE",
      "Không đọc được ảnh này. Hãy thử ảnh khác hoặc chụp lại màn hình.",
    );
  }

  try {
    const plans = shrinkPlan(
      bitmap.width,
      bitmap.height,
      maxSide,
      quality,
    );

    for (const step of plans) {
      const canvas = document.createElement("canvas");

      canvas.width = step.width;
      canvas.height = step.height;

      const context = canvas.getContext("2d");

      if (!context) {
        throw new ImageError(
          "DECODE",
          "Trình duyệt không hỗ trợ xử lý ảnh.",
        );
      }

      // Tránh PNG trong suốt chuyển sang JPEG có nền đen.
      context.fillStyle = "#ffffff";

      context.fillRect(
        0,
        0,
        step.width,
        step.height,
      );

      context.drawImage(
        bitmap,
        0,
        0,
        step.width,
        step.height,
      );

      const dataUrl = canvas.toDataURL(
        "image/jpeg",
        step.quality,
      );

      const base64 = dataUrl.split(",")[1] ?? "";

      if (
        base64.length > 0 &&
        base64.length <= MAX_B64_CHARS
      ) {
        return base64;
      }
    }
  } catch (error) {
    if (error instanceof ImageError) {
      throw error;
    }

    throw new ImageError(
      "DECODE",
      "Không xử lý được ảnh. Hãy chọn ảnh khác.",
    );
  } finally {
    bitmap.close();
  }

  throw new ImageError(
    "STILL_TOO_BIG",
    "Ảnh vẫn quá lớn sau khi nén. Hãy cắt ảnh lại hoặc chọn ảnh khác.",
  );
}
