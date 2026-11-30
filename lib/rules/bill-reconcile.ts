
import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

function normalize(value: string): string {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

type LabelContext = {
    index: number;
    text: string;
};

function findLabelContexts(
    lines: string[],
    labels: RegExp,
): LabelContext[] {
    const contexts: LabelContext[] = [];

    for (let i = 0; i < lines.length; i++) {
        const normalizedLine = lines[i]
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase();

        const match = labels.exec(normalizedLine);

        if (!match) continue;

        const originalLine = lines[i];
        const valueOnSameLine = originalLine
            .slice(match.index + match[0].length)
            .replace(/^[\s:：\-]+/, "")
            .trim();

        const nextLines = lines
            .slice(i + 1, i + 3)
            .join(" ");

        contexts.push({
            index: i,
            text: valueOnSameLine || nextLines,
        });
    }

    return contexts;
}

function matchesContext(
    value: string | null | undefined,
    contexts: LabelContext[],
): boolean {
    if (!value?.trim()) return false;

    const normalizedValue = normalize(value);

    if (!normalizedValue) return false;

    return contexts.some((context) =>
        normalize(context.text).includes(normalizedValue),
    );
}

/**
 * Đối chiếu vai trò người gửi/người nhận và số tài khoản
 * giữa dữ liệu AI trích xuất với ngữ cảnh OCR.
 *
 * Đây là kiểm tra hỗ trợ, không phải bằng chứng bill giả.
 */
export function reconcileBillExtraction(
    extracted: Analysis["extracted"],
    ocrText?: string,
): Signal[] {
    if (!extracted || !ocrText?.trim()) {
        return [];
    }

    const lines = ocrText
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

    const senderContexts = findLabelContexts(
        lines,
        /\b(nguoi gui|ten nguoi gui|nguoi chuyen|tai khoan gui|sender|from)\b/g,
    );

    const receiverContexts = findLabelContexts(
        lines,
        /\b(nguoi nhan|ten nguoi nhan|nguoi thu huong|tai khoan nhan|receiver|recipient|to)\b/g,
    );

    const accountContexts = findLabelContexts(
        lines,
        /\b(so tai khoan|tai khoan|stk|account number|account no)\b/g,
    );

    const signals: Signal[] = [];

    const senderMatchesReceiver = matchesContext(
        extracted.sender,
        receiverContexts,
    );

    const receiverMatchesSender = matchesContext(
        extracted.receiver,
        senderContexts,
    );

    const senderMatchesSender = matchesContext(
        extracted.sender,
        senderContexts,
    );

    const receiverMatchesReceiver = matchesContext(
        extracted.receiver,
        receiverContexts,
    );

    if (
        senderMatchesReceiver &&
        !senderMatchesSender &&
        receiverContexts.length > 0
    ) {
        signals.push({
            text:
                "Tên người gửi do AI trích xuất xuất hiện trong vùng thông tin người nhận trên OCR. " +
                "Có khả năng AI đã gán nhầm vai trò người gửi và người nhận.",
            level: "suspicious",
        });
    }

    if (
        receiverMatchesSender &&
        !receiverMatchesReceiver &&
        senderContexts.length > 0
    ) {
        signals.push({
            text:
                "Tên người nhận do AI trích xuất xuất hiện trong vùng thông tin người gửi trên OCR. " +
                "Có khả năng AI đã gán nhầm vai trò người gửi và người nhận.",
            level: "suspicious",
        });
    }

    const receiverMatchesAccount = matchesContext(
        extracted.receiver,
        accountContexts,
    );

    if (
        receiverMatchesAccount &&
        !receiverMatchesReceiver &&
        accountContexts.length > 0
    ) {
        signals.push({
            text:
                "Thông tin người nhận do AI trích xuất lại khớp với vùng số tài khoản trên OCR. " +
                "Cần kiểm tra xem AI có nhầm số tài khoản thành tên người nhận hay không.",
            level: "suspicious",
        });
    }

    return signals;
}
