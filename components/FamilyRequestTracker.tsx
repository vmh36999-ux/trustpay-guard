"use client";

import { useEffect, useState } from "react";

const POLLING_INTERVAL_MS = 4000;

type FamilyStatus =
    | "pending"
    | "confirmed_safe"
    | "stop";

type PollState =
    | "loading"
    | FamilyStatus
    | "expired"
    | "not_found"
    | "unavailable";

type FamilySnapshot = {
    summary: string;
    risk_level: "safe" | "suspicious" | "dangerous";
    reasons: string[];
    status: FamilyStatus;
    responder_note?: string | null;
    expires_at?: string;
};

export default function FamilyRequestTracker({
    token,
    link,
}: {
    token: string;
    link: string;
}) {
    const [snapshot, setSnapshot] =
        useState<FamilySnapshot | null>(null);

    const [status, setStatus] =
        useState<PollState>("loading");

    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        let timer: ReturnType<typeof setTimeout> | null = null;
        let controller: AbortController | null = null;

        function scheduleNext() {
            if (cancelled) return;

            timer = setTimeout(() => {
                void poll();
            }, POLLING_INTERVAL_MS);
        }

        async function poll() {
            controller = new AbortController();

            try {
                const response = await fetch(
                    `/api/family/${encodeURIComponent(token)}`,
                    {
                        method: "GET",
                        cache: "no-store",
                        signal: controller.signal,
                    },
                );

                const payload = await response
                    .json()
                    .catch(() => null);

                if (cancelled) return;

                if (response.status === 410) {
                    setStatus("expired");
                    setError(
                        payload?.error ?? "Link xác nhận đã hết hạn.",
                    );
                    return;
                }

                if (response.status === 404) {
                    setStatus("not_found");
                    setError(
                        payload?.error ?? "Không tìm thấy yêu cầu.",
                    );
                    return;
                }

                if (!response.ok) {
                    setError(
                        payload?.error ??
                        "Chưa lấy được trạng thái. Hệ thống sẽ thử lại.",
                    );

                    if (response.status === 429 || response.status >= 500) {
                        scheduleNext();
                    } else {
                        setStatus("unavailable");
                    }

                    return;
                }

                if (
                    !payload ||
                    !["pending", "confirmed_safe", "stop"].includes(
                        payload.status,
                    )
                ) {
                    setError("Dữ liệu trạng thái không hợp lệ.");
                    setStatus("unavailable");
                    return;
                }

                const next = payload as FamilySnapshot;

                setSnapshot(next);
                setStatus(next.status);
                setError(null);

                // Chỉ polling khi người thân chưa phản hồi.
                if (next.status === "pending") {
                    scheduleNext();
                }
            } catch (err) {
                if (
                    cancelled ||
                    (err instanceof Error &&
                        err.name === "AbortError")
                ) {
                    return;
                }

                setError(
                    "Mất kết nối tạm thời. Hệ thống sẽ tự thử lại.",
                );

                scheduleNext();
            }
        }

        // Kiểm tra ngay khi component được tạo.
        void poll();

        return () => {
            cancelled = true;

            if (timer) clearTimeout(timer);

            controller?.abort();
        };
    }, [token]);

    function getAbsoluteLink() {
        return new URL(link, window.location.origin).toString();
    }

    async function copyLink(): Promise<boolean> {
        const text = getAbsoluteLink();

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch {
            // Tiếp tục thử fallback.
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

    async function shareLink() {
        setNotice(null);

        const url = getAbsoluteLink();

        if (navigator.share) {
            try {
                await navigator.share({
                    title: "Nhờ bạn xác nhận giúp",
                    text: "Người thân đang cần bạn kiểm tra một tình huống.",
                    url,
                });

                setNotice("Đã mở chức năng chia sẻ.");
                return;
            } catch (err) {
                if (
                    err instanceof Error &&
                    err.name === "AbortError"
                ) {
                    return;
                }
            }
        }

        const copied = await copyLink();

        setNotice(
            copied
                ? "Đã sao chép link. Bạn có thể gửi qua Zalo hoặc SMS."
                : "Không thể chia sẻ tự động. Hãy sao chép link bên dưới.",
        );
    }

    return (
        <section className="card space-y-4">
            <h2 className="text-xl font-bold">
                Theo dõi phản hồi người thân
            </h2>

            {status === "loading" && (
                <p>Đang kiểm tra trạng thái yêu cầu…</p>
            )}

            {status === "pending" && (
                <div className="rounded-xl bg-amber-50 p-4">
                    <p className="text-xl font-bold text-amber-800">
                        ⏳ Đang chờ người thân phản hồi
                    </p>

                    <p className="mt-2 text-slate-700">
                        Hệ thống tự kiểm tra mỗi 4 giây.
                        Bạn có thể giữ trang này mở.
                    </p>
                </div>
            )}

            {status === "stop" && (
                <div
                    role="alert"
                    className="rounded-xl bg-red-100 p-5 text-red-900"
                >
                    <p className="text-2xl font-extrabold">
                        🛑 NGƯỜI THÂN KHUYÊN BẠN DỪNG LẠI
                    </p>

                    <p className="mt-2 text-lg">
                        Không chuyển tiền hoặc cung cấp thông tin cá nhân
                        cho đến khi xác minh được sự việc.
                    </p>
                </div>
            )}

            {status === "confirmed_safe" && (
                <div
                    role="status"
                    className="rounded-xl bg-green-100 p-5 text-green-900"
                >
                    <p className="text-2xl font-extrabold">
                        ✅ NGƯỜI THÂN ĐÃ XÁC NHẬN AN TOÀN
                    </p>

                    <p className="mt-2 text-lg">
                        Đây là ý kiến xác nhận của người thân,
                        không phải bảo đảm giao dịch chắc chắn an toàn.
                    </p>
                </div>
            )}

            {status === "expired" && (
                <div className="rounded-xl bg-amber-100 p-4">
                    <p className="text-xl font-bold">
                        Link xác nhận đã hết hạn
                    </p>
                </div>
            )}

            {status === "not_found" && (
                <p className="rounded-xl bg-red-100 p-4 text-red-800">
                    Không tìm thấy yêu cầu xác nhận.
                </p>
            )}

            {status === "unavailable" && (
                <p className="rounded-xl bg-amber-100 p-4">
                    Không thể tiếp tục theo dõi trạng thái.
                </p>
            )}

            {error && (
                <p className="text-sm text-slate-600">
                    {error}
                </p>
            )}

            {snapshot?.responder_note && (
                <div className="rounded-xl bg-slate-100 p-3">
                    <p className="font-semibold">
                        Lời nhắn của người thân
                    </p>
                    <p>{snapshot.responder_note}</p>
                </div>
            )}

            <div className="space-y-2">
                <p className="font-semibold">
                    Link gửi người thân
                </p>

                <a
                    href={getAbsoluteLink()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block break-all text-sm text-blue-700 underline"
                >
                    {getAbsoluteLink()}
                </a>

                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        className="btn-primary"
                        onClick={shareLink}
                    >
                        Chia sẻ link
                    </button>

                    <button
                        type="button"
                        className="btn-ghost"
                        onClick={async () => {
                            const copied = await copyLink();

                            setNotice(
                                copied
                                    ? "Đã sao chép link."
                                    : "Không sao chép được link.",
                            );
                        }}
                    >
                        Sao chép link
                    </button>
                </div>

                {notice && (
                    <p role="status" className="text-sm text-slate-600">
                        {notice}
                    </p>
                )}
            </div>
        </section>
    );
}