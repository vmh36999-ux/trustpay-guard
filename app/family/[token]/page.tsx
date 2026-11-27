
"use client";

import { useEffect, useState } from "react";

type VerificationMethod =
  | "official_website"
  | "official_phone"
  | "official_app"
  | "official_email"
  | "in_person"
  | "other";

type CheckKey =
  | "checked_official_source"
  | "confirmed_request"
  | "matched_details";

type VerificationChecks = Record<CheckKey, boolean>;

type FamilyContext = {
  origin?: "manual" | "scan";
  intended_action?: string;
  counterparty?: string;
  amount?: string;
  requested_action?: string;
  source_channel?: string;
  message_excerpt?: string;
};

type FamilyRow = {
  summary: string;
  risk_level: "safe" | "suspicious" | "dangerous";
  reasons: string[];
  status: "pending" | "confirmed_safe" | "stop";
  responder_note: string | null;
  expires_at: string;
  context?: FamilyContext;
  verification_method?: VerificationMethod | null;
  verification_checks?: Partial<VerificationChecks>;
  responded_at?: string | null;
};

type ApiError = {
  error?: string;
};

const INITIAL_CHECKS: VerificationChecks = {
  checked_official_source: false,
  confirmed_request: false,
  matched_details: false,
};

const METHOD_LABELS: Record<VerificationMethod, string> = {
  official_website: "Website chính thức",
  official_phone: "Số điện thoại chính thức",
  official_app: "Ứng dụng chính thức",
  official_email: "Email chính thức",
  in_person: "Gặp trực tiếp",
  other: "Phương thức khác",
};

const CHANNEL_LABELS: Record<string, string> = {
  zalo: "Zalo",
  phone: "Điện thoại",
  sms: "SMS",
  email: "Email",
  social: "Mạng xã hội",
  website: "Website",
  other: "Khác",
};

const CHECK_ITEMS: {
  key: CheckKey;
  label: string;
}[] = [
    {
      key: "checked_official_source",
      label: "Tôi đã tự tìm website, số điện thoại hoặc ứng dụng chính thức, không sử dụng thông tin do người gửi đáng ngờ cung cấp.",
    },
    {
      key: "confirmed_request",
      label: "Tôi đã liên hệ hoặc kiểm tra qua kênh chính thức để xác nhận yêu cầu.",
    },
    {
      key: "matched_details",
      label: "Thông tin đơn vị, người liên hệ và nội dung yêu cầu đã khớp.",
    },
  ];

function getRiskLabel(risk: FamilyRow["risk_level"]) {
  switch (risk) {
    case "safe":
      return "Được đánh giá an toàn";
    case "suspicious":
      return "Có dấu hiệu đáng ngờ";
    case "dangerous":
      return "Nguy cơ cao";
    default:
      return "Chưa xác định";
  }
}

function getStatusLabel(status: FamilyRow["status"]) {
  switch (status) {
    case "confirmed_safe":
      return "Người thân đã báo xác minh";
    case "stop":
      return "Người thân khuyên dừng lại";
    default:
      return "Đang chờ phản hồi";
  }
}

function getContextValue(value?: string) {
  return value?.trim() || "";
}

export default function FamilyResponderPage({
  params,
}: {
  params: { token: string };
}) {
  const token = params.token;

  const [row, setRow] = useState<FamilyRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [verificationMethod, setVerificationMethod] =
    useState<VerificationMethod | "">("");

  const [checks, setChecks] =
    useState<VerificationChecks>(INITIAL_CHECKS);

  const [note, setNote] = useState("");

  const canConfirm =
    verificationMethod !== "" &&
    Object.values(checks).every(Boolean);

  // Load yêu cầu từ API theo token.
  useEffect(() => {
    let active = true;

    async function loadRequest() {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch(
          `/api/family/${encodeURIComponent(token)}`,
          {
            method: "GET",
            cache: "no-store",
          },
        );

        const payload = await response.json().catch(
          () => null,
        ) as FamilyRow | ApiError | null;

        if (!active) return;

        if (response.status === 410) {
          setError("Yêu cầu xác minh đã hết hạn.");
          return;
        }

        if (!response.ok || !payload || !("summary" in payload)) {
          setError(
            payload && "error" in payload
              ? payload.error ?? "Không thể tải yêu cầu."
              : "Không thể tải yêu cầu.",
          );
          return;
        }

        setRow(payload as FamilyRow);
      } catch {
        if (active) {
          setError(
            "Không thể kết nối đến máy chủ. Vui lòng thử lại.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadRequest();

    return () => {
      active = false;
    };
  }, [token]);

  function toggleCheck(key: CheckKey, checked: boolean) {
    setChecks((previous) => ({
      ...previous,
      [key]: checked,
    }));
  }

  // Gửi quyết định đến API route.
  async function respond(decision: "confirmed_safe" | "stop") {
    if (sending || !row || row.status !== "pending") {
      return;
    }

    if (decision === "confirmed_safe" && !canConfirm) {
      setActionError(
        "Vui lòng chọn phương thức và hoàn thành cả 3 bước xác minh.",
      );
      return;
    }

    setSending(true);
    setActionError(null);

    try {
      const body = {
        decision,
        note: note.trim(),
        ...(decision === "confirmed_safe"
          ? {
            verification_method: verificationMethod,
            verification_checks: checks,
          }
          : {}),
      };

      const response = await fetch(
        `/api/family/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );

      const payload = await response.json().catch(
        () => null,
      ) as ApiError | null;

      if (!response.ok) {
        if (response.status === 410) {
          setError("Yêu cầu xác minh đã hết hạn.");
        } else {
          setActionError(
            payload?.error ?? "Không gửi được phản hồi.",
          );
        }
        return;
      }

      const selectedMethod: VerificationMethod | null =
        decision === "confirmed_safe" &&
          verificationMethod !== ""
          ? verificationMethod
          : null;

      setRow((previous) => {
        if (!previous) return previous;

        return {
          ...previous,
          status: decision,
          responder_note: note.trim() || null,
          verification_method: selectedMethod,
          verification_checks:
            decision === "confirmed_safe"
              ? checks
              : {},
          responded_at: new Date().toISOString(),
        };
      });
    } catch {
      setActionError(
        "Không thể kết nối đến máy chủ. Vui lòng thử lại.",
      );
    } finally {
      setSending(false);
    }
  }

  const context = row?.context;

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-2xl border bg-white p-6 text-center shadow-sm">
          <p className="text-gray-600">
            Đang tải yêu cầu xác minh...
          </p>
        </div>
      </main>
    );
  }

  if (error || !row) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-red-700">
            Không thể mở yêu cầu
          </h1>
          <p className="mt-3 text-gray-600">
            {error ?? "Không tìm thấy yêu cầu xác minh."}
          </p>
        </div>
      </main>
    );
  }

  const alreadyResponded = row.status !== "pending";

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <header>
        <p className="text-sm font-semibold text-blue-700">
          TRUSTPAY GUARD · FAMILY MODE
        </p>

        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          Xác minh tình huống giúp người thân
        </h1>

        <p className="mt-2 text-sm text-gray-600">
          Hãy đọc kỹ tình huống và kiểm tra thông tin
          trước khi gửi phản hồi.
        </p>
      </header>

      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-gray-900">
            Tình huống cần xác minh
          </h2>

          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
            {getRiskLabel(row.risk_level)}
          </span>
        </div>

        <p className="mt-4 whitespace-pre-wrap text-gray-800">
          {row.summary}
        </p>

        {row.reasons?.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-gray-800">
              Dấu hiệu cần chú ý
            </h3>

            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
              {row.reasons.map((reason, index) => (
                <li key={index}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {context && (
        <section className="rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-gray-900">
            Chi tiết giao dịch
          </h2>

          <dl className="mt-4 space-y-3 text-sm">
            {getContextValue(context.intended_action) && (
              <div>
                <dt className="text-gray-500">
                  Hành động dự định
                </dt>
                <dd className="mt-1 font-medium text-gray-900">
                  {context.intended_action}
                </dd>
              </div>
            )}

            {getContextValue(context.counterparty) && (
              <div>
                <dt className="text-gray-500">
                  Đối tượng liên quan
                </dt>
                <dd className="mt-1 font-medium text-gray-900">
                  {context.counterparty}
                </dd>
              </div>
            )}

            {getContextValue(context.amount) && (
              <div>
                <dt className="text-gray-500">
                  Số tiền
                </dt>
                <dd className="mt-1 font-medium text-gray-900">
                  {context.amount}
                </dd>
              </div>
            )}

            {getContextValue(context.requested_action) && (
              <div>
                <dt className="text-gray-500">
                  Yêu cầu từ đối phương
                </dt>
                <dd className="mt-1 whitespace-pre-wrap text-gray-900">
                  {context.requested_action}
                </dd>
              </div>
            )}

            {context.source_channel && (
              <div>
                <dt className="text-gray-500">
                  Kênh liên hệ
                </dt>
                <dd className="mt-1 font-medium text-gray-900">
                  {CHANNEL_LABELS[context.source_channel] ??
                    context.source_channel}
                </dd>
              </div>
            )}

            {getContextValue(context.message_excerpt) && (
              <div>
                <dt className="text-gray-500">
                  Nội dung tin nhắn được cung cấp
                </dt>
                <dd className="mt-1 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-gray-800">
                  {context.message_excerpt}
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {alreadyResponded ? (
        <section className="rounded-2xl border bg-white p-5 shadow-sm">
          {row.status === "stop" ? (
            <>
              <h2 className="text-xl font-bold text-red-700">
                NGƯỜI THÂN KHUYÊN BẠN DỪNG LẠI
              </h2>
              <p className="mt-2 text-sm text-gray-700">
                Người thân đã gửi khuyến nghị không tiếp tục
                giao dịch.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold text-green-700">
                NGƯỜI THÂN ĐÃ BÁO XÁC MINH
              </h2>
              <p className="mt-2 text-sm text-gray-700">
                Phương thức người thân khai báo:{" "}
                {row.verification_method
                  ? METHOD_LABELS[row.verification_method]
                  : "Không có thông tin"}.
              </p>
            </>
          )}

          {row.responder_note && (
            <div className="mt-4 rounded-lg bg-gray-50 p-3">
              <p className="text-xs font-semibold text-gray-500">
                Ý kiến người thân
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-gray-800">
                {row.responder_note}
              </p>
            </div>
          )}

          <p className="mt-4 text-xs text-gray-500">
            Trạng thái: {getStatusLabel(row.status)}
          </p>

          {row.status === "confirmed_safe" && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Checklist phản ánh thông tin do người thân
              tự khai báo. TrustPay Guard không tự liên hệ
              hoặc xác thực với đơn vị bên ngoài và kết quả
              này không bảo đảm giao dịch an toàn tuyệt đối.
            </p>
          )}
        </section>
      ) : (
        <>
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">
              Bước 1. Chọn kênh xác minh
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              Hãy tự tìm thông tin chính thức. Không sử dụng
              số điện thoại, đường dẫn hoặc tài khoản do
              đối phương đáng ngờ cung cấp.
            </p>

            <label
              htmlFor="verification-method"
              className="mt-4 block text-sm font-medium text-gray-700"
            >
              Phương thức xác minh
            </label>

            <select
              id="verification-method"
              value={verificationMethod}
              onChange={(event) =>
                setVerificationMethod(
                  event.target.value as
                  | VerificationMethod
                  | "",
                )
              }
              className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm"
            >
              <option value="">
                -- Chọn phương thức --
              </option>

              {Object.entries(METHOD_LABELS).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>
          </section>

          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">
              Bước 2. Hoàn thành checklist
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              Chỉ đánh dấu khi bạn thực sự đã thực hiện
              từng bước.
            </p>

            <div className="mt-4 space-y-4">
              {CHECK_ITEMS.map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-start gap-3"
                >
                  <input
                    type="checkbox"
                    checked={checks[item.key]}
                    onChange={(event) =>
                      toggleCheck(
                        item.key,
                        event.target.checked,
                      )
                    }
                    className="mt-1 h-4 w-4 rounded"
                  />

                  <span className="text-sm leading-6 text-gray-800">
                    {item.label}
                  </span>
                </label>
              ))}
            </div>

            <p className="mt-4 text-xs text-amber-700">
              Không đánh dấu hoàn thành nếu bạn chưa trực
              tiếp kiểm tra hoặc liên hệ qua kênh chính thức.
            </p>
          </section>

          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">
              Bước 3. Ý kiến người thân
            </h2>

            <label
              htmlFor="responder-note"
              className="mt-3 block text-sm text-gray-600"
            >
              Ghi chú hoặc lý do khuyến nghị (không bắt buộc)
            </label>

            <textarea
              id="responder-note"
              value={note}
              onChange={(event) =>
                setNote(event.target.value.slice(0, 200))
              }
              maxLength={200}
              rows={3}
              placeholder="Ví dụ: Tôi đã gọi số điện thoại trên website chính thức..."
              className="mt-2 w-full rounded-lg border border-gray-300 p-3 text-sm"
            />

            <p className="mt-1 text-right text-xs text-gray-500">
              {note.length}/200 ký tự
            </p>
          </section>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {actionError}
            </div>
          )}

          <section className="space-y-3">
            <button
              type="button"
              onClick={() => respond("confirmed_safe")}
              disabled={!canConfirm || sending}
              className="w-full rounded-xl bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-gray-300"
            >
              {sending
                ? "Đang gửi phản hồi..."
                : "Xác nhận đã kiểm tra"}
            </button>

            <button
              type="button"
              onClick={() => respond("stop")}
              disabled={sending}
              className="w-full rounded-xl border border-red-300 bg-white px-4 py-3 font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Khuyên người thân dừng lại
            </button>

            <p className="text-center text-xs text-gray-500">
              Bạn có thể chọn Dừng lại bất cứ lúc nào,
              không cần hoàn thành checklist.
            </p>
          </section>
        </>
      )}

      <footer className="pb-6 text-center text-xs text-gray-500">
        TrustPay Guard chỉ hỗ trợ kiểm tra và trao đổi thông tin.
        Checklist do người thân tự khai báo, không phải bằng chứng
        xác thực độc lập từ hệ thống.
      </footer>
    </main>
  );
}
