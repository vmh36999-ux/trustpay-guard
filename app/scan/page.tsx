
"use client";

import { useEffect, useState } from "react";

import ResultCard from "@/components/ResultCard";
import ImageUpload from "@/components/ImageUpload";
import ResultSkeleton from "@/components/ResultSkeleton";
import ErrorPanel from "@/components/ErrorPanel";

import { useAnalyze } from "@/lib/useAnalyze";
import { useElapsed } from "@/lib/useElapsed";
import { stageMessage } from "@/lib/errors";

const MAX_CHARS = 4000;

const DEMO =
  "[NGÂN HÀNG] Tài khoản của quý khách sẽ bị khóa trong 2 giờ do chưa cập nhật sinh trắc học. Truy cập http://vcb-xacthuc.top để cập nhật ngay.";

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

  function setImage(
    base64: string | null,
    previewUrl: string | null,
  ) {
    setImg(base64);
    setPreview(previewUrl);
  }

  function useDemo() {
    reset();

    setImage(null, null);
    setImgError(null);
    setText(DEMO);
  }

  const canSubmit =
    !loading &&
    (text.trim().length > 0 || !!img);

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

        <button
          type="button"
          className="btn-ghost"
          disabled={loading}
          onClick={useDemo}
        >
          Dùng mẫu demo
        </button>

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

      {imgError && (
        <p
          role="alert"
          className="rounded-xl bg-danger-bg p-3 text-danger"
        >
          {imgError}
        </p>
      )}

      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Ảnh đã chọn để kiểm tra"
          className="max-h-64 rounded-xl border object-contain"
        />
      )}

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

      <div
        id="scan-result"
        className="scroll-mt-4"
      >
        {loading && (
          <ResultSkeleton
            message={stageMessage(elapsed)}
            onCancel={
              elapsed >= 12000 ? cancel : undefined
            }
          />
        )}

        {!loading && errorInfo && (
          <ErrorPanel
            error={errorInfo}
            onRetry={retry}
          />
        )}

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
