
"use client";

import { useState } from "react";
import Link from "next/link";

import type { Analysis } from "@/lib/ai/schema";
import type { BillForensicsResponse } from "@/lib/bill/forensics";

import RiskBadge from "./RiskBadge";
import SpeakButton from "./SpeakButton";
import BillExtractedDetails from "./BillExtractedDetails";
import FamilyRequestTracker from "@/components/FamilyRequestTracker";

import {
  BILL_VERIFICATION_UNVERIFIED,
  type BillVerification,
} from "@/lib/bill/verification";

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
  token?: string;
  link?: string;
  error?: string;
};

function imageFormatLabel(format: string): string {
  switch (format) {
    case "image/jpeg":
      return "JPEG";

    case "image/png":
      return "PNG";

    case "image/webp":
      return "WebP";

    default:
      return "Không xác định";
  }
}

/**
 * Hiển thị kết quả Image Forensics.
 *
 * Forensics chỉ cung cấp thông tin kỹ thuật hỗ trợ.
 * Không được dùng riêng để kết luận bill giả.
 */
function BillForensicsPanel({
  forensics,
}: {
  forensics?: BillForensicsResponse;
}) {
  if (!forensics) {
    return null;
  }

  const report = forensics.report;

  return (
    <section
      className="card space-y-3"
      aria-labelledby="bill-forensics-title"
    >
      <div>
        <h3
          id="bill-forensics-title"
          className="text-lg font-bold"
        >
          Kiểm tra ảnh gốc
        </h3>

        <p className="mt-1 text-sm text-slate-600">
          Hệ thống kiểm tra cấu trúc ảnh và một số thông tin
          metadata để tìm dấu hiệu bất thường.
        </p>
      </div>

      {forensics.status === "analyzed" && report && (
        <>
          <div
            className={
              report.structureValid
                ? "rounded-lg border border-slate-300 bg-slate-50 p-3"
                : "rounded-lg border border-amber-300 bg-amber-50 p-3"
            }
            role="status"
          >
            <p className="font-semibold text-slate-900">
              {report.structureValid
                ? "Không phát hiện lỗi trong phần cấu trúc ảnh đã kiểm tra."
                : "Có vấn đề trong cấu trúc ảnh cần lưu ý."}
            </p>

            <p className="mt-1 text-sm text-slate-700">
              {forensics.message}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">
                Định dạng
              </p>

              <p className="mt-1 font-semibold text-slate-900">
                {imageFormatLabel(report.format)}
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">
                Phạm vi kiểm tra
              </p>

              <p className="mt-1 font-semibold text-slate-900">
                Cấu trúc container
              </p>
            </div>
          </div>

          <details className="rounded-lg border border-slate-200 p-3">
            <summary className="cursor-pointer font-semibold text-slate-800">
              Xem chi tiết metadata và cấu trúc
            </summary>

            <div className="mt-3 space-y-3">
              <div>
                <h4 className="font-semibold text-slate-800">
                  Thông tin metadata
                </h4>

                <ul className="mt-2 space-y-2 text-sm text-slate-700">
                  <li className="flex justify-between gap-3">
                    <span>EXIF</span>
                    <span className="font-medium">
                      {report.metadata.exifPresent
                        ? "Có"
                        : "Không tìm thấy"}
                    </span>
                  </li>

                  <li className="flex justify-between gap-3">
                    <span>XMP</span>
                    <span className="font-medium">
                      {report.metadata.xmpPresent
                        ? "Có"
                        : "Không tìm thấy"}
                    </span>
                  </li>

                  <li className="flex justify-between gap-3">
                    <span>Trường Software</span>
                    <span className="font-medium">
                      {report.metadata.softwareFieldPresent
                        ? "Có"
                        : "Không tìm thấy"}
                    </span>
                  </li>

                  <li className="flex justify-between gap-3">
                    <span>Tên phần mềm chỉnh sửa đã biết</span>
                    <span className="font-medium">
                      {report.metadata.knownEditorMentioned
                        ? "Có ghi nhận"
                        : "Không ghi nhận"}
                    </span>
                  </li>
                </ul>
              </div>

              {report.observations.length > 0 && (
                <div>
                  <h4 className="font-semibold text-slate-800">
                    Nhận xét từ hệ thống
                  </h4>

                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-slate-700">
                    {report.observations.map(
                      (observation, index) => (
                        <li key={index}>{observation}</li>
                      ),
                    )}
                  </ul>
                </div>
              )}

              {report.structureIssues.length > 0 && (
                <div>
                  <h4 className="font-semibold text-amber-800">
                    Vấn đề cấu trúc
                  </h4>

                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-amber-900">
                    {report.structureIssues.map(
                      (issue, index) => (
                        <li key={index}>{issue}</li>
                      ),
                    )}
                  </ul>
                </div>
              )}
            </div>
          </details>

          <p className="text-xs text-slate-500">
            Tên phần mềm chỉnh sửa hoặc metadata bị thiếu
            không phải bằng chứng bill giả. Kiểm tra cấu
            trúc ảnh cũng không xác nhận tiền đã vào tài khoản.
          </p>
        </>
      )}

      {forensics.status === "unavailable" && (
        <div
          className="rounded-lg border border-slate-200 bg-slate-50 p-3"
          role="status"
        >
          <p className="font-semibold text-slate-800">
            Chưa phân tích được ảnh gốc
          </p>

          <p className="mt-1 text-sm text-slate-600">
            {forensics.message}
          </p>

          <p className="mt-2 text-xs text-slate-500">
            Hệ thống vẫn có thể sử dụng ảnh đã nén để
            đọc nội dung bill bằng OCR.
          </p>
        </div>
      )}

      {forensics.status === "error" && (
        <div
          className="rounded-lg border border-amber-300 bg-amber-50 p-3"
          role="status"
        >
          <p className="font-semibold text-amber-900">
            Không hoàn tất được kiểm tra ảnh gốc
          </p>

          <p className="mt-1 text-sm text-amber-900">
            {forensics.message}
          </p>

          <p className="mt-2 text-xs text-amber-800">
            Kết quả OCR và các quy tắc kiểm tra bill
            vẫn được giữ độc lập.
          </p>
        </div>
      )}
    </section>
  );
}

export default function ResultCard({
  r,
  aiFailed,
  billMode = false,
  verification,
  forensics,
}: {
  r: Analysis;
  aiFailed?: boolean;
  billMode?: boolean;
  verification?: BillVerification;
  forensics?: BillForensicsResponse;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [familyToken, setFamilyToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const billVerification =
    verification ?? BILL_VERIFICATION_UNVERIFIED;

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
        typeof payload.link !== "string" ||
        typeof payload.token !== "string"
      ) {
        throw new Error(
          payload?.error ||
          "Chưa tạo được link gửi người thân.",
        );
      }

      setLink(payload.link);
      setFamilyToken(payload.token);
      setNotice("Đã tạo link xác nhận cho người thân.");

      if (navigator.share) {
        try {
          await navigator.share({
            title: "Nhờ bạn xem giúp",
            text: r.share_message,
            url: payload.link,
          });
        } catch (shareError) {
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

  const speakText = [
    r.headline,
    "Vì sao:",
    ...r.reasons,
    "Việc nên làm:",
    ...r.actions,
    ...(billMode
      ? [
        "Lưu ý: Chưa xác minh giao dịch. Hãy tự mở ứng dụng ngân hàng và kiểm tra lịch sử giao dịch trước khi giao hàng.",
      ]
      : []),
  ].join(". ");

  return (
    <section
      className="space-y-4"
      aria-label="Kết quả phân tích"
    >
      {/* Cảnh báo AI/OCR thất bại */}
      {aiFailed && (
        <p className="rounded-xl bg-warn-bg p-3 text-warn">
          {billMode
            ? "OCR hoặc AI không thể hoàn tất phân tích. Đây là kết quả sơ bộ từ các quy tắc kiểm tra của hệ thống."
            : "AI tạm thời bận. Đây là kết quả sơ bộ từ các quy tắc kiểm tra của hệ thống."}
        </p>
      )}

      {/* Trạng thái xác minh giao dịch dành riêng cho Bill */}
      {billMode && (
        <section
          className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4"
          aria-labelledby="bill-verification-title"
        >
          <div>
            <p className="text-sm font-bold text-amber-800">
              CHƯA XÁC MINH GIAO DỊCH
            </p>

            <h3
              id="bill-verification-title"
              className="mt-1 text-lg font-extrabold text-amber-950"
            >
              Chưa xác nhận tiền đã vào tài khoản
            </h3>

            <p className="mt-2 text-sm text-amber-950">
              {billVerification.message}
            </p>
          </div>

          <div className="space-y-3 rounded-lg bg-white p-3">
            <h4 className="font-bold text-slate-900">
              Cách tự kiểm tra trên điện thoại
            </h4>

            <p className="text-sm text-slate-600">
              Bạn hãy làm lần lượt từng bước sau:
            </p>

            <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-800">
              <li>
                Mở ứng dụng ngân hàng hoặc MoMo của chính bạn
                bằng biểu tượng trên điện thoại. Không bấm
                vào đường link người khác gửi.
              </li>

              <li>
                Tự đăng nhập tài khoản. Không đưa mật khẩu
                hoặc mã OTP cho bất kỳ ai.
              </li>

              <li>
                Chọn mục <strong>Lịch sử giao dịch</strong>,
                <strong> Giao dịch</strong> hoặc
                <strong> Biến động số dư</strong>.
              </li>

              <li>
                Tìm giao dịch có đúng số tiền và thời gian
                ghi trên bill.
              </li>

              <li>
                Mở chi tiết để kiểm tra số tiền đã được
                ghi có vào tài khoản của bạn và giao dịch
                có trạng thái thành công hay chưa.
              </li>
            </ol>
          </div>

          <div className="rounded-lg border border-red-300 bg-red-50 p-3">
            <p className="font-bold text-red-800">
              Không tìm thấy giao dịch?
            </p>

            <p className="mt-1 text-sm text-red-900">
              Không giao hàng, không hoàn tiền và không
              xác nhận đã nhận tiền. Hãy liên hệ ngân hàng
              qua ứng dụng hoặc số điện thoại chính thức.
            </p>
          </div>

          <p className="text-xs text-amber-900">
            Không nhờ người gửi bill đăng nhập hộ hoặc cung
            cấp mã OTP. Chỉ lịch sử giao dịch trong tài khoản
            nhận tiền mới giúp kiểm tra khoản tiền đã được ghi có.
          </p>
        </section>
      )}

      {/* Image Forensics */}
      {billMode && (
        <BillForensicsPanel forensics={forensics} />
      )}

      {/* Mức độ rủi ro */}
      {billMode && r.risk_level === "safe" ? (
        <p className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
          Chưa phát hiện dấu hiệu bất thường rõ ràng trong nội dung OCR.
        </p>
      ) : (
        <RiskBadge level={r.risk_level} />
      )}

      <h2 className="text-2xl font-extrabold">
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
      <div className="card space-y-3 border-blue-300">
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
      {billMode && (
        <BillExtractedDetails extracted={r.extracted} />
      )}

      {/* Tin nhắn chia sẻ */}
      <div className="card space-y-3">
        <h3 className="text-lg font-bold">
          Tin nhắn gửi người thân
        </h3>

        <p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 select-all">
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
      <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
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

      {/* Theo dõi phản hồi của người thân */}
      {link && familyToken && (
        <FamilyRequestTracker
          token={familyToken}
          link={link}
        />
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
