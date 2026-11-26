
"use client";

import { useState } from "react";
import Link from "next/link";

import type { Analysis } from "@/lib/ai/schema";

import RiskBadge from "./RiskBadge";
import SpeakButton from "./SpeakButton";

/**
 * Sao chép văn bản.
 * Có fallback khi Clipboard API không khả dụng.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Tiếp tục thử cách sao chép dự phòng.
  }

  let textarea: HTMLTextAreaElement | null = null;

  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);
    textarea.select();

    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea?.remove();
  }
}

type FamilyResponse = {
  link?: string;
  error?: string;
};

export default function ResultCard({
  r,
  aiFailed,
}: {
  r: Analysis;
  aiFailed?: boolean;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function copyShareMessage() {
    setCopying(true);
    setNotice(null);

    try {
      const success = await copyText(r.share_message);

      setNotice(
        success
          ? "Đã sao chép tin nhắn. Bạn có thể dán vào Zalo hoặc SMS."
          : "Không sao chép được. Bạn có thể chọn và sao chép nội dung bên dưới.",
      );
    } finally {
      setCopying(false);
    }
  }

  async function askFamily() {
    setBusy(true);
    setNotice(null);

    try {
      const response = await fetch("/api/family", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          summary: r.headline,
          risk_level: r.risk_level,
          reasons: r.reasons,
        }),
      });

      const payload = await response
        .json()
        .catch(() => null) as FamilyResponse | null;

      if (
        !response.ok ||
        !payload ||
        typeof payload.link !== "string"
      ) {
        throw new Error(
          payload?.error ||
          "Chưa tạo được link gửi người thân.",
        );
      }

      setLink(payload.link);
      setNotice("Đã tạo link xác nhận cho người thân.");

      // Mở bảng chia sẻ nếu trình duyệt hỗ trợ.
      if (navigator.share) {
        try {
          await navigator.share({
            title: "Nhờ bạn xem giúp",
            text: r.share_message,
            url: payload.link,
          });
        } catch (shareError) {
          // Người dùng chủ động đóng bảng chia sẻ
          // không có nghĩa là tạo link thất bại.
          if (
            shareError instanceof Error &&
            shareError.name !== "AbortError"
          ) {
            setNotice(
              "Link đã tạo. Bạn có thể sao chép link để gửi người thân.",
            );
          }
        }
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Không kết nối được hệ thống. Bạn thử lại sau nhé.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyFamilyLink() {
    if (!link) return;

    const success = await copyText(
      new URL(link, window.location.origin).toString(),
    );

    setNotice(
      success
        ? "Đã sao chép link gửi người thân."
        : "Không sao chép được link. Hãy mở link bên dưới.",
    );
  }

  const speakText = [
    r.headline,
    "Vì sao:",
    ...r.reasons,
    "Việc nên làm:",
    ...r.actions,
  ].join(". ");

  return (
    <section className="space-y-4" aria-live="polite">
      {aiFailed && (
        <p className="rounded-xl bg-warn-bg p-3 text-warn">
          AI tạm thời bận. Đây là kết quả sơ bộ từ các quy tắc
          kiểm tra của hệ thống.
        </p>
      )}

      {/* Mức độ rủi ro */}
      <RiskBadge level={r.risk_level} />

      <h2 className="text-xl font-bold">
        {r.headline}
      </h2>

      {/* Lý do */}
      <div className="card space-y-2">
        <h3 className="text-lg font-bold">
          Vì sao?
        </h3>

        <ul className="list-disc space-y-2 pl-5">
          {r.reasons.map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
      </div>

      {/* Hành động */}
      <div className="card space-y-2 border-blue-300">
        <h3 className="text-lg font-bold">
          Việc nên làm ngay
        </h3>

        <ol className="list-decimal space-y-2 pl-5">
          {r.actions.map((action, index) => (
            <li key={index}>{action}</li>
          ))}
        </ol>
      </div>

      {/* Bằng chứng */}
      {r.evidence_used.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">
            AI đã dựa vào những gì?
          </summary>

          <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-700">
            {r.evidence_used.map((evidence, index) => (
              <li key={index}>{evidence}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Dữ liệu trích xuất từ ảnh */}
      {r.extracted && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">
            Thông tin AI đọc được từ ảnh
          </summary>

          <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            {Object.entries(r.extracted).map(([key, value]) => (
              <div
                key={key}
                className="flex flex-col rounded-lg bg-slate-50 p-2"
              >
                <dt className="text-slate-500">{key}</dt>
                <dd className="break-words font-medium">
                  {value ?? "Không đọc được"}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {/* Tin nhắn chia sẻ */}
      <div className="card space-y-3">
        <h3 className="text-lg font-bold">
          Tin nhắn gửi người thân
        </h3>

        <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 select-all">
          {r.share_message}
        </p>

        <button
          type="button"
          className="btn-ghost w-full"
          disabled={copying}
          onClick={copyShareMessage}
        >
          {copying ? "Đang sao chép…" : "📋 Sao chép tin nhắn"}
        </button>
      </div>

      {/* Các công cụ */}
      <div className="flex flex-wrap gap-3">
        <SpeakButton text={speakText} />

        <button
          type="button"
          className="btn-primary"
          onClick={askFamily}
          disabled={busy}
        >
          {busy
            ? "Đang tạo link…"
            : "👨‍👩‍👧 Nhờ người thân xem"}
        </button>

        <Link
          className="btn-ghost"
          href="/lookup"
        >
          Tra số tài khoản
        </Link>
      </div>

      {/* Kết quả chia sẻ */}
      {link && (
        <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
          <p className="font-semibold text-blue-900">
            Link xác nhận cho người thân
          </p>

          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-sm text-blue-700 underline"
          >
            {link}
          </a>

          <button
            type="button"
            className="btn-ghost"
            onClick={copyFamilyLink}
          >
            Sao chép link
          </button>
        </div>
      )}

      {notice && (
        <p
          role="status"
          className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700"
        >
          {notice}
        </p>
      )}

      {/* Giới hạn và độ tin cậy */}
      <p className="text-sm text-slate-500">
        {r.limitations}
      </p>

      <p className="text-sm text-slate-500">
        Độ tin cậy: {Math.round(r.confidence * 100)}%.
        Đây là kết quả hỗ trợ tham khảo, không thay thế việc
        xác minh trực tiếp qua kênh chính thức.
      </p>
    </section>
  );
}
