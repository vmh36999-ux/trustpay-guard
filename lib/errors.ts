
export type ErrorCode =
    | "RATE_LIMIT"
    | "BAD_INPUT"
    | "BAD_IMAGE"
    | "TOO_LARGE"
    | "SERVER"
    | "NETWORK"
    | "TIMEOUT";

export type ErrorInfo = {
    code: ErrorCode;
    message: string;
    /** Số giây phải chờ trước khi thử lại */
    retryAfter?: number;
    /** Xác định có thể thử lại hay cần sửa dữ liệu */
    canRetry: boolean;
};

const KNOWN: ErrorCode[] = [
    "RATE_LIMIT",
    "BAD_INPUT",
    "BAD_IMAGE",
    "TOO_LARGE",
    "SERVER",
];

export function parseRetryAfter(
    header: string | null | undefined,
    bodyValue?: unknown,
): number | undefined {
    const fromBody =
        typeof bodyValue === "number" && bodyValue > 0
            ? bodyValue
            : undefined;

    const parsed = header ? Number(header) : NaN;

    const value =
        Number.isFinite(parsed) && parsed > 0
            ? parsed
            : fromBody;

    return value
        ? Math.min(Math.ceil(value), 3600)
        : undefined;
}

export function classifyHttp(
    status: number,
    body: unknown,
    retryAfterHeader?: string | null,
): ErrorInfo {
    const data =
        body && typeof body === "object"
            ? (body as {
                code?: unknown;
                error?: unknown;
                retryAfter?: unknown;
            })
            : {};

    const code = KNOWN.includes(data.code as ErrorCode)
        ? (data.code as ErrorCode)
        : undefined;

    const serverMessage =
        typeof data.error === "string" &&
            data.error.length <= 200
            ? data.error
            : undefined;

    if (status === 429 || code === "RATE_LIMIT") {
        const retryAfter =
            parseRetryAfter(
                retryAfterHeader,
                data.retryAfter,
            ) ?? 30;

        return {
            code: "RATE_LIMIT",
            retryAfter,
            canRetry: true,
            message: `Bạn thử hơi nhiều lần. Vui lòng đợi ${retryAfter} giây rồi thử lại.`,
        };
    }

    if (status === 413 || code === "TOO_LARGE") {
        return {
            code: "TOO_LARGE",
            canRetry: false,
            message:
                serverMessage ??
                "Nội dung hoặc ảnh quá lớn. Hãy chọn ảnh nhỏ hơn hoặc cắt bớt nội dung.",
        };
    }

    if (code === "BAD_IMAGE") {
        return {
            code: "BAD_IMAGE",
            canRetry: false,
            message:
                "Không đọc được ảnh. Hãy chọn ảnh PNG, JPEG hoặc WebP, hoặc chụp lại màn hình.",
        };
    }

    if (status === 400 || code === "BAD_INPUT") {
        return {
            code: "BAD_INPUT",
            canRetry: false,
            message:
                serverMessage ??
                "Nội dung chưa hợp lệ. Hãy nhập tin nhắn hoặc chọn ảnh rồi thử lại.",
        };
    }

    if (status >= 500 || code === "SERVER") {
        return {
            code: "SERVER",
            canRetry: true,
            message:
                "Hệ thống đang bận. Bạn đợi vài giây rồi thử lại nhé.",
        };
    }

    return {
        code: "SERVER",
        canRetry: true,
        message: "Có lỗi không mong muốn. Bạn thử lại nhé.",
    };
}

export function networkError(): ErrorInfo {
    return {
        code: "NETWORK",
        canRetry: true,
        message:
            "Không kết nối được mạng. Kiểm tra Wi-Fi hoặc 4G rồi thử lại.",
    };
}

export function timeoutError(): ErrorInfo {
    return {
        code: "TIMEOUT",
        canRetry: true,
        message:
            "Chờ quá lâu mà chưa có kết quả. Mạng hoặc AI đang chậm, bạn thử lại nhé.",
    };
}

/** Câu trạng thái thay đổi theo thời gian chờ. */
export function stageMessage(ms: number): string {
    if (ms < 2000) {
        return "Đang kiểm tra nội dung và đường link…";
    }

    if (ms < 6000) {
        return "AI đang phân tích, vài giây nữa là có kết quả…";
    }

    if (ms < 12000) {
        return "Hơi lâu một chút, AI vẫn đang xử lý…";
    }

    return "Mạng hoặc AI đang chậm. Bạn có thể đợi thêm hoặc hủy rồi thử lại.";
}
