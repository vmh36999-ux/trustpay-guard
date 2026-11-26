
"use client";

import { useState } from "react";

import ResultCard from "@/components/ResultCard";
import ImageUpload from "@/components/ImageUpload";
import { useAnalyze } from "@/lib/useAnalyze";

export default function BillPage() {
  const [img, setImg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const {
    loading,
    error,
    data,
    run,
  } = useAnalyze("/api/bill");

  function handleImageReady(
    base64: string,
    previewUrl: string,
  ) {
    setImg(base64);
    setPreview(previewUrl);
    setUploadError(null);
  }

  function handleUploadError(message: string) {
    setUploadError(message);
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">
          Kiểm tra bill chuyển khoản
        </h1>

        <p className="text-slate-600">
          Tải ảnh biên nhận chuyển khoản khách gửi để kiểm tra
          thông tin và phát hiện dấu hiệu bất thường.
        </p>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
        <h2 className="font-semibold text-amber-900">
          Quan trọng: Không giao hàng chỉ dựa trên ảnh bill
        </h2>

        <p className="mt-2 text-sm text-amber-900">
          AI và OCR chỉ hỗ trợ đọc thông tin và phát hiện dấu
          hiệu bất thường. Ảnh chụp không chứng minh tiền đã
          vào tài khoản.
        </p>

        <p className="mt-2 text-sm font-medium text-amber-900">
          Luôn tự mở ứng dụng ngân hàng chính thức để kiểm tra
          số dư và lịch sử giao dịch trước khi giao hàng.
        </p>
      </div>

      <div className="space-y-3">
        <ImageUpload
          label="📷 Tải ảnh bill chuyển khoản"
          onReady={handleImageReady}
          onError={handleUploadError}
          disabled={loading}
        />

        {preview && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">
              Ảnh đã chọn
            </p>

            <img
              src={preview}
              alt="Ảnh bill chuyển khoản đã chọn"
              className="max-h-80 max-w-full rounded-xl border border-slate-200 object-contain"
            />
          </div>
        )}
      </div>

      {uploadError && (
        <p
          role="alert"
          className="rounded-xl bg-danger-bg p-3 text-danger"
        >
          {uploadError}
        </p>
      )}

      <button
        type="button"
        className="btn-primary w-full"
        disabled={loading || !img}
        onClick={() => {
          if (img) {
            run({ imageBase64: img });
          }
        }}
      >
        {loading
          ? "Đang đọc và kiểm tra bill…"
          : "Kiểm tra bill"}
      </button>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-bg p-3 text-danger"
        >
          {error}
        </p>
      )}

      {data && (
        <ResultCard
          r={data.result}
          aiFailed={data.aiFailed}
          billMode
        />
      )}
    </div>
  );
}
