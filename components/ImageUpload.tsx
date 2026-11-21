"use client";
import { compressImage } from "@/lib/clientImage";

export default function ImageUpload({ onReady, label = "📷 Chọn / chụp ảnh" }: { onReady: (b64: string, previewUrl: string) => void; label?: string }) {
  return (
    <label className="btn-ghost cursor-pointer">
      {label}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const b64 = await compressImage(f);
          onReady(b64, URL.createObjectURL(f));
        }}
      />
    </label>
  );
}
