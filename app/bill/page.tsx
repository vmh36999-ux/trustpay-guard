"use client";

import { useEffect, useState } from "react";
import ResultCard from "@/components/ResultCard";
import ImageUpload from "@/components/ImageUpload";
import PageHeader from "@/components/PageHeader";
import { useAnalyze } from "@/lib/useAnalyze";

export default function BillPage() {
  const [img, setImg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const { loading, error, data, run, reset } = useAnalyze("/api/bill");

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function handleImageReady(base64: string, previewUrl: string) {
    reset();
    setImg(base64);
    setPreview(previewUrl);
    setUploadError(null);
  }

  function handleUploadError(message: string) {
    reset();
    setUploadError(message);
    setImg(null);
    setPreview(null);
  }

  return (
    <div className="page-shell page-shell-narrow">
      <PageHeader
        eyebrow="DÀNH CHO NGƯỜI NHẬN THANH TOÁN"
        title="Kiểm tra bill chuyển khoản"
        description="Tải ảnh biên nhận khách gửi để đọc thông tin giao dịch và nhận biết dấu hiệu bất thường."
      />

      <section className="alert alert-warning mb-5" aria-labelledby="bill-warning-title">
        <h2 id="bill-warning-title" className="text-lg font-bold">Không giao hàng chỉ dựa trên ảnh bill</h2>
        <p className="mt-1">
          Ảnh chụp không chứng minh tiền đã vào tài khoản. AI và OCR chỉ hỗ trợ đọc thông tin,
          không xác nhận giao dịch ngân hàng.
        </p>
        <p className="mt-2 font-semibold">
          Hãy tự mở ứng dụng ngân hàng chính thức để kiểm tra số dư và lịch sử giao dịch trước khi giao hàng.
        </p>
      </section>

      <section className="card space-y-4" aria-labelledby="bill-upload-title">
        <div>
          <h2 id="bill-upload-title" className="section-title">1. Chọn ảnh biên nhận</h2>
          <p className="helper-text">Ảnh cần rõ nét, đầy đủ nội dung giao dịch và không bị cắt mất góc.</p>
        </div>

        <ImageUpload label="Chọn ảnh bill chuyển khoản" onReady={handleImageReady} onError={handleUploadError} disabled={loading} />

        {preview && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-sm font-semibold">Xem trước ảnh đã chọn</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Ảnh bill chuyển khoản đã chọn" className="max-h-80 max-w-full rounded-lg object-contain" />
            <button type="button" className="mt-3 text-sm font-semibold text-blue-700 underline" disabled={loading} onClick={() => { reset(); setImg(null); setPreview(null); }}>
              Bỏ ảnh đã chọn
            </button>
          </div>
        )}

        {uploadError && <p role="alert" className="alert alert-danger">{uploadError}</p>}

        <button
          type="button"
          className="btn-primary w-full"
          disabled={loading || !img}
          onClick={() => { if (img) run({ imageBase64: img }); }}
        >
          {loading ? "Đang đọc và kiểm tra bill…" : "Kiểm tra bill"}
        </button>

        {error && <p role="alert" className="alert alert-danger">{error}</p>}
      </section>

      {data && <section className="mt-6" aria-label="Kết quả kiểm tra bill"><ResultCard r={data.result} aiFailed={data.aiFailed} billMode /></section>}
    </div>
  );
}
