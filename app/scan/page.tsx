"use client";

import { useEffect, useState } from "react";
import ResultCard from "@/components/ResultCard";
import WebsiteFetchNotice, { type WebsiteFetchInfo } from "@/components/WebsiteFetchNotice";
import ImageUpload from "@/components/ImageUpload";
import ResultSkeleton from "@/components/ResultSkeleton";
import ErrorPanel from "@/components/ErrorPanel";
import PageHeader from "@/components/PageHeader";
import { useAnalyze } from "@/lib/useAnalyze";
import { useElapsed } from "@/lib/useElapsed";
import { stageMessage } from "@/lib/errors";
import demoData from "@/samples/messages.json";

type ScanExtra = { websiteFetch?: WebsiteFetchInfo | null };

const MAX_CHARS = 4000;

export default function ScanPage() {
  const [text, setText] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imgError, setImgError] = useState<string | null>(null);

  const { loading, errorInfo, data, run, retry, cancel, reset } =
    useAnalyze<ScanExtra>("/api/scan");
  const elapsed = useElapsed(loading);

  useEffect(() => {
    if (!loading && (data || errorInfo)) {
      window.setTimeout(() => {
        document.getElementById("scan-result")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 0);
    }
  }, [loading, data, errorInfo]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function setImage(base64: string | null, previewUrl: string | null) {
    setImg(base64);
    setPreview(previewUrl);
  }

  function applyDemoSample(sampleText: string) {
    reset();
    setImage(null, null);
    setImgError(null);
    setText(sampleText);
  }

  const canSubmit = !loading && (text.trim().length > 0 || !!img);

  function submit() {
    if (!canSubmit) return;
    run({ text: text.trim() || undefined, imageBase64: img ?? undefined });
  }

  return (
    <div className="page-shell page-shell-narrow">
      <PageHeader
        eyebrow="KIỂM TRA NỘI DUNG"
        title="Tin nhắn hoặc đường link đáng ngờ"
        description="Dán nội dung bạn nhận được hoặc tải ảnh chụp màn hình. Nếu có đường link, hệ thống sẽ thử đọc HTML tĩnh của link đầu tiên trong giới hạn an toàn."
      />

      <section className="card space-y-5" aria-labelledby="scan-input-title">
        <div>
          <h2 id="scan-input-title" className="section-title">1. Nhập nội dung cần kiểm tra</h2>
          <label htmlFor="scan-message" className="field-label mt-4">Tin nhắn hoặc đường link</label>
          <textarea
            id="scan-message"
            className="input min-h-[180px]"
            placeholder="Dán nguyên văn tin nhắn hoặc đường link vào đây…"
            value={text}
            maxLength={MAX_CHARS}
            disabled={loading}
            onChange={(event) => {
              if (data || errorInfo) reset();
              setText(event.target.value);
            }}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="helper-text mt-0">Không nhập OTP, mật khẩu hoặc thông tin thẻ.</span>
            <span className="text-sm tabular-nums text-slate-600">{text.length}/{MAX_CHARS} ký tự</span>
          </div>
          {text.length > 0 && (
            <button type="button" className="mt-3 text-sm font-semibold text-blue-700 underline underline-offset-4" disabled={loading} onClick={() => setText("")}>
              Xóa nội dung đã nhập
            </button>
          )}
        </div>

        <div className="border-t border-slate-200 pt-5">
          <h3 className="font-bold text-slate-800">Hoặc tải ảnh chụp màn hình</h3>
          <p className="helper-text">Chọn ảnh trong thiết bị hoặc chụp ảnh bằng camera (nếu trình duyệt hỗ trợ).</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <ImageUpload
              disabled={loading}
              onReady={(base64, previewUrl) => {
                reset();
                setImgError(null);
                setImage(base64, previewUrl);
              }}
              onError={(message) => {
                setImage(null, null);
                setImgError(message);
              }}
            />
            {preview && (
              <button type="button" className="btn-ghost" disabled={loading} onClick={() => { setImage(null, null); reset(); }}>
                Bỏ ảnh đã chọn
              </button>
            )}
          </div>

          {preview && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 text-sm font-semibold">Ảnh đã chọn</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Ảnh đã chọn để kiểm tra" className="max-h-72 max-w-full rounded-lg object-contain" />
            </div>
          )}
        </div>

        {imgError && <p role="alert" className="alert alert-danger">{imgError}</p>}

        <div className="border-t border-slate-200 pt-5">
          <h3 className="font-bold text-slate-800">Thử với nội dung mẫu</h3>
          <p className="helper-text">Các mẫu dưới đây được tạo để minh họa, không phải tin nhắn của người thật.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {demoData.messages.map((sample) => (
              <button key={sample.id} type="button" className="btn-ghost" disabled={loading} onClick={() => applyDemoSample(sample.text)}>
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="btn-primary w-full" disabled={!canSubmit} onClick={submit}>
          {loading ? "Đang kiểm tra nội dung…" : "Bắt đầu kiểm tra"}
        </button>
      </section>

      <section id="scan-result" className="mt-6 scroll-mt-6 space-y-4" aria-label="Kết quả kiểm tra">
        {loading && <ResultSkeleton message={stageMessage(elapsed)} onCancel={elapsed >= 12000 ? cancel : undefined} />}
        {!loading && errorInfo && <ErrorPanel error={errorInfo} onRetry={retry} />}
        {!loading && data?.websiteFetch && <WebsiteFetchNotice websiteFetch={data.websiteFetch} />}
        {!loading && data && <ResultCard r={data.result} aiFailed={data.aiFailed} />}
      </section>
    </div>
  );
}