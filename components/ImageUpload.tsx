
"use client";

import { useState } from "react";
import {
  compressImage,
  ImageError,
} from "@/lib/clientImage";

type ImageUploadProps = {
  onReady: (base64: string, previewUrl: string) => void;
  onError?: (message: string) => void;
  label?: string;
  disabled?: boolean;
};

export default function ImageUpload({
  onReady,
  onError,
  label = "📷 Chọn / chụp ảnh",
  disabled = false,
}: ImageUploadProps) {
  const [busy, setBusy] = useState(false);

  return (
    <label
      aria-disabled={disabled || busy}
      className={`btn-ghost cursor-pointer ${disabled || busy
          ? "pointer-events-none opacity-50"
          : ""
        }`}
    >
      {busy ? "Đang xử lý ảnh…" : label}

      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif"
        className="hidden"
        disabled={disabled || busy}
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];

          // Cho phép chọn lại đúng file đó lần tiếp theo.
          input.value = "";

          if (!file) return;

          setBusy(true);

          try {
            const base64 = await compressImage(file);

            const previewUrl = URL.createObjectURL(file);

            onReady(base64, previewUrl);
          } catch (error) {
            const message =
              error instanceof ImageError
                ? error.message
                : "Không đọc được ảnh. Hãy thử ảnh khác.";

            if (onError) {
              onError(message);
            } else {
              alert(message);
            }
          } finally {
            setBusy(false);
          }
        }}
      />
    </label>
  );
}
