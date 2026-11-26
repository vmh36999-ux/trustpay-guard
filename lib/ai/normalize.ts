
import {
    EXTRACTED_FIELD_KEYS,
} from "./schema";

/**
 * Chuẩn hóa đầu ra AI trước khi đưa vào AnalysisSchema.
 *
 * - Chỉ sửa lỗi hình thức.
 * - Không thay đổi risk_level.
 * - Không thay đổi scam_type.
 * - Không tự suy diễn dữ liệu giao dịch.
 */

const EXTRACTED_KEYS = EXTRACTED_FIELD_KEYS;

type ExtractedKey = (typeof EXTRACTED_KEYS)[number];

const EXTRACTED_KEY_SET = new Set<string>(EXTRACTED_KEYS);

/**
 * Cắt chuỗi nếu vượt quá giới hạn.
 */
function cut(v: unknown, n: number): unknown {
    if (typeof v !== "string") return v;

    const s = v.trim();

    return s.length > n
        ? s.slice(0, n - 1).trimEnd() + "…"
        : s;
}

/**
 * Chuẩn hóa danh sách string.
 */
function list(
    v: unknown,
    maxItems: number,
    maxLen: number,
): unknown {
    if (!Array.isArray(v)) return v;

    return v
        .filter(
            (x): x is string =>
                typeof x === "string" &&
                x.trim().length > 0,
        )
        .slice(0, maxItems)
        .map((s) => cut(s, maxLen) as string);
}

/**
 * Chỉ giữ tên trường hợp lệ trong schema.
 *
 * - Loại bỏ giá trị không hợp lệ.
 * - Loại bỏ phần tử trùng lặp.
 */
function normalizeFieldList(value: unknown): ExtractedKey[] {
    if (!Array.isArray(value)) return [];

    return [
        ...new Set(
            value.filter(
                (item): item is ExtractedKey =>
                    typeof item === "string" &&
                    EXTRACTED_KEY_SET.has(item),
            ),
        ),
    ];
}

/**
 * Chuẩn hóa dữ liệu đầu vào của AI.
 */
export function normalizeToolInput(input: unknown): unknown {
    if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input)
    ) {
        return input;
    }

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

    // Confidence nằm trong khoảng 0 đến 1.
    if (typeof o.confidence === "number") {
        o.confidence = Math.min(
            1,
            Math.max(0, o.confidence),
        );
    }

    // Chuẩn hóa extracted.
    if (
        o.extracted &&
        typeof o.extracted === "object" &&
        !Array.isArray(o.extracted)
    ) {
        const e = o.extracted as Record<string, unknown>;

        /**
         * Luôn tạo đủ 7 trường dữ liệu.
         *
         * Dữ liệu cũ chưa có bank_name sẽ được bổ sung null.
         */
        const filled = Object.fromEntries(
            EXTRACTED_KEYS.map((key) => {
                const value = e[key];

                return [
                    key,
                    typeof value === "string" && value.trim()
                        ? cut(value, 160)
                        : null,
                ];
            }),
        ) as Record<ExtractedKey, string | null>;

        // Chuẩn hóa hai danh sách trạng thái OCR.
        const unreadableFields = normalizeFieldList(
            e.unreadable_fields,
        ).filter((key) => filled[key] === null);

        const unreadableSet = new Set(unreadableFields);

        const notDetectedFields = normalizeFieldList(
            e.not_detected_fields,
        ).filter(
            (key) =>
                filled[key] === null &&
                !unreadableSet.has(key),
        );

        // Kiểm tra có dữ liệu hoặc trạng thái OCR hay không.
        const hasExtractedValue = Object.values(filled).some(
            (value) => value !== null,
        );

        const hasOcrStatus =
            unreadableFields.length > 0 ||
            notDetectedFields.length > 0;

        /**
         * Chỉ xóa extracted khi:
         * - Không có dữ liệu nào.
         * - Không có trạng thái OCR nào.
         */
        if (!hasExtractedValue && !hasOcrStatus) {
            delete o.extracted;
        } else {
            o.extracted = {
                ...filled,
                unreadable_fields: unreadableFields,
                not_detected_fields: notDetectedFields,
            };
        }
    } else {
        delete o.extracted;
    }

    return o;
}
