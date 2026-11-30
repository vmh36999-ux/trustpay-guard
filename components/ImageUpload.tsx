
"use client";

import { useState } from "react";
import { compressImage, ImageError } from "@/lib/clientImage";

type ImageUploadProps = {
  onReady: (
    base64: string,
    previewUrl: string,
    originalFile: File,
  ) => void;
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
  const unavailable = disabled || busy;

  return (
    <div className="space-y-2" aria-busy={busy}>
      <label
        className={`btn-ghost upload-control relative inline-flex cursor-pointer overflow-hidden ${unavailable ? "pointer-events-none opacity-55" : ""
          }`}
      >
        <span>{busy ? "Đang xử lý ảnh…" : label}</span>

        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          disabled={unavailable}
          aria-label={label}
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];

            input.value = "";

            if (!file) return;

            setBusy(true);

            try {
              const base64 = await compressImage(file);
              const previewUrl = URL.createObjectURL(file);

              // Trả cả ảnh JPEG đã nén và file gốc.
              onReady(base64, previewUrl, file);
            } catch (error) {
              const message =
                error instanceof ImageError
                  ? error.message
                  : "Không đọc được ảnh. Hãy thử ảnh khác.";

              if (onError) {
                onError(message);
              } else {
                window.alert(message);
              }
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>

      <p className="helper-text mt-0">
        Hỗ trợ ảnh PNG, JPEG và WEBP. HEIC/HEIF hiện chưa được hỗ trợ.
      </p>

      {busy && (
        <p className="helper-text mt-0" role="status">
          Đang chuẩn bị ảnh để kiểm tra.
        </p>
      )}
    </div>
  );
}
