
import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

type BillExtracted = NonNullable<Analysis["extracted"]>;

// Chỉ chọn các trường dữ liệu dạng string | null.
// Không đưa unreadable_fields và not_detected_fields vào đây.
type RequiredBillFieldKey =
    | "amount"
    | "sender"
    | "receiver"
    | "txn_time"
    | "txn_id";

const REQUIRED_FIELDS: Array<{
    key: RequiredBillFieldKey;
    label: string;
}> = [
        { key: "amount", label: "số tiền giao dịch" },
        { key: "sender", label: "tên người gửi" },
        { key: "receiver", label: "tên người nhận" },
        { key: "txn_time", label: "thời gian giao dịch" },
        { key: "txn_id", label: "mã giao dịch" },
    ];
const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 2 * 60 * 1000;

function isMissing(value: string | null | undefined): boolean {
    if (value == null || !value.trim()) return true;

    return /^(null|n\/?a|không đọc được|không thấy|không có|-)$/i.test(
        value.trim(),
    );
}

/**
 * Kiểm tra nhóm chữ số và dấu phân cách tiền tệ.
 *
 * Chấp nhận ví dụ:
 * - 1000000
 * - 1.000.000
 * - 1,000,000
 * - 1 000 000
 * - 1.000.000,50
 * - 1,000,000.50
 *
 * Không cố gắng xác định giá trị tiền thực tế.
 */
export function isPlausibleAmountFormat(value: string): boolean {
    let normalized = value
        .trim()
        .replace(/^(?:vnd|vnđ|đ|₫)\s*/iu, "")
        .replace(/\s*(?:vnd|vnđ|đồng|đ|₫)$/iu, "")
        .replace(/[\s\u00a0]/g, "");

    if (!normalized || !/^\d+(?:[.,]\d+)*$/.test(normalized)) {
        return false;
    }

    if (/^\d+$/.test(normalized)) {
        return true;
    }

    const hasDot = normalized.includes(".");
    const hasComma = normalized.includes(",");

    // Có cả dấu chấm và dấu phẩy:
    // chấp nhận dấu phân nhóm hàng nghìn và dấu thập phân ở cuối.
    if (hasDot && hasComma) {
        const decimalSeparator =
            normalized.lastIndexOf(".") > normalized.lastIndexOf(",")
                ? "."
                : ",";

        const parts = normalized.split(decimalSeparator);

        if (parts.length !== 2) return false;

        const [integerPart, decimalPart] = parts;

        if (!/^\d{1,2}$/.test(decimalPart)) {
            return false;
        }

        const groupingSeparator =
            decimalSeparator === "." ? "," : ".";

        const groups = integerPart.split(groupingSeparator);

        return (
            groups.length >= 2 &&
            /^\d{1,3}$/.test(groups[0]) &&
            groups.slice(1).every((group) => /^\d{3}$/.test(group))
        );
    }

    // Chỉ có một loại dấu phân cách.
    const separator = hasDot ? "." : ",";
    const groups = normalized.split(separator);

    if (groups.length === 2) {
        const [integerPart, decimalOrGroupPart] = groups;

        const validThousandsGrouping =
            /^\d{1,3}$/.test(integerPart) &&
            /^\d{3}$/.test(decimalOrGroupPart);

        const validDecimal =
            /^\d{1,12}$/.test(integerPart) &&
            /^\d{1,2}$/.test(decimalOrGroupPart);

        return validThousandsGrouping || validDecimal;
    }

    return (
        /^\d{1,3}$/.test(groups[0]) &&
        groups.slice(1).every((group) => /^\d{3}$/.test(group))
    );
}

type ParsedTransactionTime =
    | { kind: "date"; dateKey: string }
    | { kind: "datetime"; timestamp: number };

function dateKey(year: number, month: number, day: number): string {
    return [
        String(year).padStart(4, "0"),
        String(month).padStart(2, "0"),
        String(day).padStart(2, "0"),
    ].join("-");
}

function validDateParts(
    year: number,
    month: number,
    day: number,
    hour = 0,
    minute = 0,
    second = 0,
): boolean {
    if (
        year < 1900 ||
        year > 9999 ||
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > 31 ||
        hour < 0 ||
        hour > 23 ||
        minute < 0 ||
        minute > 59 ||
        second < 0 ||
        second > 59
    ) {
        return false;
    }

    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

/**
 * Chuyển thời gian trên bill về timestamp.
 *
 * Hỗ trợ:
 * - 26/11/2026
 * - 26/11/2026 17:30
 * - 26-11-2026 17:30:00
 * - 2026-11-26
 * - 2026-11-26T17:30:00
 * - ISO datetime có múi giờ.
 *
 * Thời gian không có múi giờ được hiểu là giờ Việt Nam (UTC+7).
 */
function parseTransactionTime(
    value: string,
): ParsedTransactionTime | null {
    const input = value.trim();

    // ISO datetime có múi giờ rõ ràng.
    const zonedIso = input.match(
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})$/i,
    );

    if (zonedIso) {
        const [, year, month, day, hour, minute, second] = zonedIso;

        if (
            !validDateParts(
                Number(year),
                Number(month),
                Number(day),
                Number(hour),
                Number(minute),
                Number(second ?? 0),
            )
        ) {
            return null;
        }

        const timestamp = Date.parse(input);

        return Number.isFinite(timestamp)
            ? { kind: "datetime", timestamp }
            : null;
    }

    // YYYY-MM-DD hoặc YYYY-MM-DD HH:mm[:ss].
    const iso = input.match(
        /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
    );

    if (iso) {
        const [, y, m, d, h, min, sec] = iso;

        const year = Number(y);
        const month = Number(m);
        const day = Number(d);

        if (!validDateParts(year, month, day)) return null;

        if (h === undefined) {
            return { kind: "date", dateKey: dateKey(year, month, day) };
        }

        const hour = Number(h);
        const minute = Number(min);
        const second = Number(sec ?? 0);

        if (
            !validDateParts(year, month, day, hour, minute, second)
        ) {
            return null;
        }

        return {
            kind: "datetime",
            timestamp:
                Date.UTC(year, month - 1, day, hour, minute, second) -
                VIETNAM_UTC_OFFSET_MS,
        };
    }

    // DD/MM/YYYY, DD-MM-YYYY hoặc DD.MM.YYYY.
    const vietnamese = input.match(
        /^(\d{1,2})([/. -])(\d{1,2})\2(\d{4})(?:[ T,]+\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
    );

    if (!vietnamese) return null;

    const [, d, , m, y, h, min, sec] = vietnamese;

    const year = Number(y);
    const month = Number(m);
    const day = Number(d);

    if (!validDateParts(year, month, day)) return null;

    if (h === undefined) {
        return { kind: "date", dateKey: dateKey(year, month, day) };
    }

    const hour = Number(h);
    const minute = Number(min);
    const second = Number(sec ?? 0);

    if (!validDateParts(year, month, day, hour, minute, second)) {
        return null;
    }

    return {
        kind: "datetime",
        timestamp:
            Date.UTC(year, month - 1, day, hour, minute, second) -
            VIETNAM_UTC_OFFSET_MS,
    };
}

function vietnamDateKey(now: Date): string {
    // Việt Nam sử dụng UTC+7 và không áp dụng DST.
    const vietnamTime = new Date(
        now.getTime() + VIETNAM_UTC_OFFSET_MS,
    );

    return dateKey(
        vietnamTime.getUTCFullYear(),
        vietnamTime.getUTCMonth() + 1,
        vietnamTime.getUTCDate(),
    );
}

function isFutureTransactionTime(
    value: string,
    now: Date,
): boolean {
    const parsed = parseTransactionTime(value);

    if (!parsed) return false;

    if (parsed.kind === "date") {
        return parsed.dateKey > vietnamDateKey(now);
    }

    return parsed.timestamp > now.getTime() + FUTURE_TOLERANCE_MS;
}

/**
 * Kiểm tra các dấu hiệu bất thường dựa trên dữ liệu AI trích xuất.
 *
 * Tất cả signal ở đây chỉ là suspicious.
 * Không thể kết luận bill giả chỉ vì thiếu một trường.
 */
export function billSignals(
    extracted: Analysis["extracted"],
    now: Date = new Date(),
): Signal[] {
    const signals: Signal[] = [];

    if (!extracted) {
        return [
            {
                text:
                    "Chưa trích xuất được thông tin giao dịch từ ảnh. " +
                    "Cần kiểm tra ảnh bill và đối chiếu trong ứng dụng ngân hàng.",
                level: "suspicious",
            },
        ];
    }

    for (const field of REQUIRED_FIELDS) {
        if (isMissing(extracted[field.key])) {
            signals.push({
                text:
                    `Không trích xuất được ${field.label} từ ảnh bill. ` +
                    "Cần kiểm tra lại thông tin trên ảnh hoặc ứng dụng ngân hàng.",
                level: "suspicious",
            });
        }
    }

    const amount = extracted.amount;

    if (
        typeof amount === "string" &&
        !isMissing(amount) &&
        !isPlausibleAmountFormat(amount)
    ) {
        signals.push({
            text:
                "Định dạng số tiền trích xuất được không rõ ràng hoặc có dấu phân cách bất thường. " +
                "Cần đối chiếu số tiền trên ứng dụng ngân hàng.",
            level: "suspicious",
        });
    }

    const transactionTime = extracted.txn_time;

    if (
        typeof transactionTime === "string" &&
        !isMissing(transactionTime) &&
        isFutureTransactionTime(transactionTime, now)
    ) {
        signals.push({
            text:
                "Thời gian giao dịch trên bill nằm trong tương lai so với thời điểm kiểm tra. " +
                "Cần xác minh lại thời gian và lịch sử giao dịch.",
            level: "suspicious",
        });
    }

    return signals;
}


/**
 * Gắn cảnh báo Bill Rules vào kết quả AI.
 *
 * - safe + bất thường => suspicious.
 * - suspicious/dangerous được giữ nguyên.
 * - Không bao giờ tự nâng bill lên dangerous.
 * - Đồng bộ trạng thái các trường dữ liệu bắt buộc:
 *   + null và chưa được đánh dấu unreadable => not_detected.
 *   + đã unreadable thì không đưa vào not_detected.
 */
export function applyBillSignals(
    analysis: Analysis,
    signals: Signal[],
): Analysis {
    if (signals.length === 0) return analysis;

    let extracted = analysis.extracted;

    if (extracted) {
        const unreadableFields = new Set(
            extracted.unreadable_fields,
        );

        const notDetectedFields = new Set(
            extracted.not_detected_fields,
        );

        for (const field of REQUIRED_FIELDS) {
            const value = extracted[field.key];

            if (isMissing(value)) {
                // Nếu AI đã đánh dấu unreadable thì giữ nguyên.
                if (!unreadableFields.has(field.key)) {
                    notDetectedFields.add(field.key);
                }
            } else {
                // Trường có giá trị thì không được đánh dấu thiếu.
                unreadableFields.delete(field.key);
                notDetectedFields.delete(field.key);
            }
        }

        // Không cho phép một trường nằm trong cả hai danh sách.
        for (const key of unreadableFields) {
            notDetectedFields.delete(key);
        }

        extracted = {
            ...extracted,
            unreadable_fields: [...unreadableFields],
            not_detected_fields: [...notDetectedFields],
        };
    }

    const reasons = [
        ...new Set([
            ...signals.map((signal) => signal.text),
            ...analysis.reasons,
        ]),
    ].slice(0, 5);

    const evidence_used = [
        ...new Set([
            ...signals.map((signal) => signal.text),
            ...analysis.evidence_used,
        ]),
    ].slice(0, 10);

    const balanceAction =
        "Trước khi giao hàng, mở ứng dụng ngân hàng chính thức để kiểm tra số dư và lịch sử giao dịch.";

    const actions = [
        ...new Set([balanceAction, ...analysis.actions]),
    ].slice(0, 5);

    const shouldRaiseToSuspicious =
        analysis.risk_level === "safe";

    return {
        ...analysis,

        ...(extracted ? { extracted } : {}),

        risk_level: shouldRaiseToSuspicious
            ? "suspicious"
            : analysis.risk_level,

        headline: shouldRaiseToSuspicious
            ? "Bill có thông tin cần xác minh trước khi giao hàng"
            : analysis.headline,

        reasons,
        evidence_used,
        actions,

        share_message: shouldRaiseToSuspicious
            ? "Ảnh bill có một số thông tin cần xác minh. " +
              "Hãy kiểm tra số dư và lịch sử giao dịch trong ứng dụng ngân hàng chính thức trước khi giao hàng."
            : analysis.share_message,

        limitations: (
            analysis.limitations +
            " Một số thông tin trên ảnh chưa được xác minh; ảnh không chứng minh tiền đã vào tài khoản."
        ).slice(0, 240),
    };
}
