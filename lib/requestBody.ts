
export class RequestBodyTooLargeError extends Error {
    constructor(
        readonly maxBytes: number,
    ) {
        super("REQUEST_BODY_TOO_LARGE");
        this.name = "RequestBodyTooLargeError";
    }
}

/**
 * Đọc request body nhưng không bao giờ tích lũy quá maxBytes.
 *
 * Kiểm tra Content-Length trước để từ chối sớm khi có thể.
 * Vẫn đếm byte thực tế để bảo vệ trường hợp Content-Length
 * bị thiếu hoặc không phản ánh đúng kích thước body.
 */
export async function readRequestBodyLimited(
    request: Request,
    maxBytes: number,
): Promise<Uint8Array> {
    if (
        !Number.isSafeInteger(maxBytes) ||
        maxBytes <= 0
    ) {
        throw new RangeError("maxBytes không hợp lệ");
    }

    const contentLength =
        request.headers.get("content-length");

    if (contentLength !== null) {
        const declaredBytes = Number(contentLength);

        if (
            Number.isFinite(declaredBytes) &&
            declaredBytes > maxBytes
        ) {
            throw new RequestBodyTooLargeError(maxBytes);
        }
    }

    if (!request.body) {
        return new Uint8Array(0);
    }

    const reader = request.body.getReader();

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            if (!value) {
                continue;
            }

            // Dùng phép trừ để tránh tổng byte vượt ngưỡng.
            if (value.byteLength > maxBytes - totalBytes) {
                await reader.cancel().catch(() => undefined);

                throw new RequestBodyTooLargeError(maxBytes);
            }

            totalBytes += value.byteLength;
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    const result = new Uint8Array(totalBytes);

    let offset = 0;

    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
    }

    return result;
}
