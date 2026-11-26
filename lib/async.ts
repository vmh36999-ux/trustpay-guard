
/**
 * Chờ tối đa `ms` mili giây.
 *
 * Nếu quá thời gian:
 * - Trả về fallback.
 * - Không làm thay đổi kết quả của Promise gốc.
 * - Dọn timer sau khi hoàn thành.
 */
export async function withTimeout<T>(
    promise: Promise<T>,
    ms: number,
    fallback: T,
): Promise<T> {
    if (!Number.isFinite(ms) || ms <= 0) {
        throw new Error("Timeout phải lớn hơn 0");
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
    });

    try {
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}
