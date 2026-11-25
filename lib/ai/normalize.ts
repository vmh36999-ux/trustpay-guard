
/**
 * Normalize AI Tool Output
 *
 * Chuẩn hóa dữ liệu phân tích từ Gemini trước khi đưa vào AnalysisSchema.
 *
 * Lưu ý:
 * - Chỉ sửa lỗi hình thức.
 * - Không thay đổi risk_level.
 * - Không thay đổi scam_type.
 */

const EXTRACTED_KEYS = [
    "amount",
    "sender",
    "receiver",
    "account_hint",
    "txn_time",
    "txn_id",
] as const;

/**
 * Cắt chuỗi nếu vượt quá giới hạn.
 *
 * Ví dụ:
 * cut("Hello World", 5) => "Hell…"
 */
function cut(v: unknown, n: number): unknown {
    if (typeof v !== "string") return v;

    const s = v.trim();

    return s.length > n
        ? s.slice(0, n - 1).trimEnd() + "…"
        : s;
}

/**
 * Chuẩn hóa danh sách string:
 * - Loại bỏ phần tử không phải string.
 * - Loại bỏ chuỗi rỗng.
 * - Giới hạn số lượng phần tử.
 * - Cắt nội dung từng phần tử nếu quá dài.
 */
function list(
    v: unknown,
    maxItems: number,
    maxLen: number
): unknown {
    if (!Array.isArray(v)) return v;

    return v
        .filter(
            (x): x is string =>
                typeof x === "string" && x.trim().length > 0
        )
        .slice(0, maxItems)
        .map((s) => cut(s, maxLen) as string);
}

/**
 * Chuẩn hóa dữ liệu đầu vào của tool report_analysis.
 */
export function normalizeToolInput(input: unknown): unknown {
    // Không tự sửa dữ liệu nếu đầu vào không phải object.
    if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input)
    ) {
        return input;
    }

    // Tạo object mới, không sửa trực tiếp dữ liệu gốc.
    const o: Record<string, unknown> = {
        ...(input as Record<string, unknown>),
    };

    // Giới hạn độ dài các trường string.
    o.headline = cut(o.headline, 160);
    o.share_message = cut(o.share_message, 600);
    o.limitations = cut(o.limitations, 240);

    // Chuẩn hóa các danh sách.
    o.reasons = list(o.reasons, 5, 400);
    o.actions = list(o.actions, 5, 400);
    o.evidence_used = list(o.evidence_used, 10, 300);

    // Confidence phải nằm trong khoảng 0 đến 1.
    if (typeof o.confidence === "number") {
        o.confidence = Math.min(
            1,
            Math.max(0, o.confidence)
        );
    }

    // Chuẩn hóa dữ liệu trích xuất từ ảnh bill.
    if (
        o.extracted &&
        typeof o.extracted === "object" &&
        !Array.isArray(o.extracted)
    ) {
        const e = o.extracted as Record<string, unknown>;

        const filled = Object.fromEntries(
            EXTRACTED_KEYS.map((key) => [
                key,
                typeof e[key] === "string" && e[key].trim()
                    ? e[key]
                    : null,
            ])
        );

        // Không có thông tin nào được trích xuất:
        // xóa extracted để giao diện không hiện khung rỗng.
        if (Object.values(filled).every((x) => x === null)) {
            delete o.extracted;
        } else {
            o.extracted = filled;
        }
    } else {
        delete o.extracted;
    }

    return o;
}

