"use client";

import { useEffect, useState } from "react";

import ResultCard from "@/components/ResultCard";
import ImageUpload from "@/components/ImageUpload";
import ResultSkeleton from "@/components/ResultSkeleton";
import ErrorPanel from "@/components/ErrorPanel";

import { useAnalyze } from "@/lib/useAnalyze";
import { useElapsed } from "@/lib/useElapsed";
import { stageMessage } from "@/lib/errors";

import demoData from "@/samples/messages.json";

const MAX_CHARS = 4000;

export default function ScanPage() {
  const [text, setText] = useState("");

  const [img, setImg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const [imgError, setImgError] = useState<string | null>(
    null,
  );

  const {
    loading,
    errorInfo,
    data,
    run,
    retry,
    cancel,
    reset,
  } = useAnalyze("/api/scan");

  const elapsed = useElapsed(loading);

  // Tự động cuộn tới kết quả hoặc lỗi.
  useEffect(() => {
    if (!loading && (data || errorInfo)) {
      window.setTimeout(() => {
        document
          .getElementById("scan-result")
          ?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
      }, 0);
    }
  }, [loading, data, errorInfo]);

  // Thu hồi URL preview để tránh rò rỉ bộ nhớ.
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  // Quản lý ảnh người dùng chọn.
  function setImage(
    base64: string | null,
    previewUrl: string | null,
  ) {
    setImg(base64);
    setPreview(previewUrl);
  }

  // Chọn một trong bốn mẫu demo.
  function applyDemoSample(sampleText: string) {
    // Xóa kết quả cũ và hủy request trước đó.
    reset();

    // Bỏ ảnh preview cũ.
    setImage(null, null);

    // Xóa lỗi upload ảnh.
    setImgError(null);

    // Điền nội dung mẫu vào textarea.
    setText(sampleText);
  }

  // Kiểm tra điều kiện cho phép scan.
  const canSubmit =
    !loading &&
    (text.trim().length > 0 || !!img);

  // Gửi nội dung tới API scan.
  function submit() {
    if (!canSubmit) return;

    run({
      text: text.trim() || undefined,
      imageBase64: img ?? undefined,
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">
        Kiểm tra tin nhắn / link
      </h1>

      {/* Khu vực nhập tin nhắn hoặc đường link */}
      <div>
        <label
          htmlFor="scan-message"
          className="sr-only"
        >
          Tin nhắn hoặc đường link cần kiểm tra
        </label>

        <textarea
          id="scan-message"
          className="input min-h-[160px]"
          placeholder="Dán tin nhắn hoặc link đáng ngờ vào đây…"
          value={text}
          maxLength={MAX_CHARS}
          disabled={loading}
          onChange={(event) =>
            setText(event.target.value)
          }
        />

        <div className="mt-1 flex justify-between text-sm text-slate-500">
          <span>
            {text.length > 0 && (
              <button
                type="button"
                className="underline"
                disabled={loading}
                onClick={() => setText("")}
              >
                Xóa nội dung
              </button>
            )}
          </span>

          <span>
            {text.length}/{MAX_CHARS}
          </span>
        </div>
      </div>

      {/* Upload ảnh và các mẫu demo */}
      <div className="flex flex-wrap items-center gap-3">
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

        {demoData.messages.map((sample) => (
          <button
            key={sample.id}
            type="button"
            className="btn-ghost"
            disabled={loading}
            onClick={() => applyDemoSample(sample.text)}
            title={sample.text}
            aria-label={`Dùng mẫu demo: ${sample.label}`}
          >
            {sample.label}
          </button>
        ))}

        {preview && (
          <button
            type="button"
            className="btn-ghost"
            disabled={loading}
            onClick={() => {
              setImage(null, null);
              reset();
            }}
          >
            Bỏ ảnh
          </button>
        )}
      </div>

      {/* Lỗi upload ảnh */}
      {imgError && (
        <p
          role="alert"
          className="rounded-xl bg-danger-bg p-3 text-danger"
        >
          {imgError}
        </p>
      )}

      {/* Preview ảnh */}
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Ảnh đã chọn để kiểm tra"
          className="max-h-64 rounded-xl border object-contain"
        />
      )}

      {/* Nút bắt đầu phân tích */}
      <button
        type="button"
        className="btn-primary w-full"
        disabled={!canSubmit}
        onClick={submit}
      >
        {loading
          ? "AI đang kiểm tra…"
          : "Kiểm tra ngay"}
      </button>

      {/* Khu vực kết quả */}
      <div
        id="scan-result"
        className="scroll-mt-4"
      >
        {/* Loading */}
        {loading && (
          <ResultSkeleton
            message={stageMessage(elapsed)}
            onCancel={
              elapsed >= 12000 ? cancel : undefined
            }
          />
        )}

        {/* Lỗi và retry */}
        {!loading && errorInfo && (
          <ErrorPanel
            error={errorInfo}
            onRetry={retry}
          />
        )}

        {/* Kết quả phân tích */}
        {!loading && data && (
          <ResultCard
            r={data.result}
            aiFailed={data.aiFailed}
          />
        )}
      </div>
    </div>
  );
}