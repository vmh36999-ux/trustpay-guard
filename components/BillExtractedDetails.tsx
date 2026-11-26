
import type { Analysis } from "@/lib/ai/schema";

type BillExtracted = NonNullable<Analysis["extracted"]>;

type BillValueField =
    | "amount"
    | "sender"
    | "receiver"
    | "bank_name"
    | "account_hint"
    | "txn_time"
    | "txn_id";

const BILL_FIELDS: Array<{
    key: BillValueField;
    label: string;
}> = [
        { key: "amount", label: "Số tiền giao dịch" },
        { key: "sender", label: "Người gửi" },
        { key: "receiver", label: "Người nhận" },
        { key: "bank_name", label: "Ngân hàng" },
        { key: "account_hint", label: "Tài khoản (đã che)" },
        { key: "txn_time", label: "Thời gian giao dịch" },
        { key: "txn_id", label: "Mã giao dịch" },
    ];

function getStatus(
    value: string | null,
    unreadable: boolean,
    notDetected: boolean,
): {
    label: string;
    className: string;
} {
    if (value?.trim()) {
        return {
            label: "Đã trích xuất từ OCR",
            className: "bg-green-50 text-green-700",
        };
    }

    if (unreadable) {
        return {
            label: "Có dấu vết nhưng không đọc rõ",
            className: "bg-amber-50 text-amber-800",
        };
    }

    if (notDetected) {
        return {
            label: "Không tìm thấy trong văn bản OCR",
            className: "bg-slate-100 text-slate-700",
        };
    }

    return {
        label: "Chưa xác định",
        className: "bg-slate-100 text-slate-600",
    };
}

export default function BillExtractedDetails({
    extracted,
}: {
    extracted: Analysis["extracted"];
}) {
    if (!extracted) {
        return (
            <section className="card space-y-3" aria-labelledby="bill-extracted-title">
                <h3
                    id="bill-extracted-title"
                    className="text-lg font-bold"
                >
                    Thông tin trích xuất từ bill
                </h3>

                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                    <p className="font-semibold text-amber-900">
                        Chưa trích xuất được thông tin giao dịch
                    </p>

                    <p className="mt-2 text-sm text-amber-900">
                        Ảnh có thể bị mờ, không chứa nội dung chuyển khoản
                        hoặc OCR không đọc được văn bản.
                    </p>
                </div>

                <div className="space-y-2 text-sm text-slate-600">
                    <p className="font-semibold text-slate-800">
                        Bạn nên thử:
                    </p>

                    <ul className="list-disc space-y-1 pl-5">
                        <li>Chọn ảnh rõ nét, không bị rung hoặc mất góc.</li>
                        <li>Đảm bảo nội dung giao dịch và số tiền nhìn rõ.</li>
                        <li>Chọn đúng ảnh biên nhận chuyển khoản.</li>
                    </ul>
                </div>

                <p className="text-xs text-slate-500">
                    Nếu đây không phải ảnh bill chuyển khoản, hệ thống
                    không thể trích xuất thông tin giao dịch phù hợp.
                </p>
            </section>
        );
    }

    const unreadableFields = new Set(
        extracted.unreadable_fields ?? [],
    );

    const notDetectedFields = new Set(
        extracted.not_detected_fields ?? [],
    );

    return (
        <section
            className="card space-y-3"
            aria-labelledby="bill-extracted-title"
        >
            <div>
                <h3
                    id="bill-extracted-title"
                    className="text-lg font-bold"
                >
                    Thông tin trích xuất từ bill
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                    Dữ liệu được đọc từ văn bản OCR. Bạn cần tự đối
                    chiếu với thông tin trên ứng dụng ngân hàng.
                </p>
            </div>

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {BILL_FIELDS.map((field) => {
                    const value = extracted[field.key];
                    const hasValue =
                        typeof value === "string" && value.trim().length > 0;

                    const status = getStatus(
                        value,
                        unreadableFields.has(field.key),
                        notDetectedFields.has(field.key),
                    );

                    return (
                        <div
                            key={field.key}
                            className="min-w-0 rounded-lg border border-slate-200 p-3"
                        >
                            <dt className="text-sm text-slate-500">
                                {field.label}
                            </dt>

                            <dd className="mt-1 break-words font-semibold text-slate-900">
                                {hasValue ? value : status.label}
                            </dd>

                            <dd className="mt-2">
                                <span
                                    className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${status.className}`}
                                >
                                    {status.label}
                                </span>
                            </dd>
                        </div>
                    );
                })}
            </dl>

            <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-semibold">
                    Lưu ý về kết quả OCR
                </p>

                <p>
                    "Không tìm thấy trong văn bản OCR" không chứng minh
                    rằng trường đó không xuất hiện trên ảnh gốc. OCR có
                    thể bỏ sót nội dung.
                </p>

                <p>
                    "Có dấu vết nhưng không đọc rõ" nghĩa là văn bản OCR
                    có dấu hiệu liên quan nhưng chưa đủ dữ liệu để đọc.
                </p>
            </div>
        </section>
    );
}
