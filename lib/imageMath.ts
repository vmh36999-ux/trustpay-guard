
/**
 * Các hàm tính toán thuần phục vụ nén ảnh.
 * Không sử dụng DOM nên có thể kiểm thử bằng Vitest.
 */

export type ShrinkStep = {
    width: number;
    height: number;
    quality: number;
};

/**
 * Thu nhỏ ảnh để cạnh dài không vượt quá maxSide.
 * Giữ nguyên tỷ lệ và không bao giờ phóng to.
 */
export function fitWithin(
    width: number,
    height: number,
    maxSide: number,
): { width: number; height: number } {
    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        !Number.isFinite(maxSide) ||
        width <= 0 ||
        height <= 0 ||
        maxSide <= 0
    ) {
        throw new RangeError("Kích thước ảnh không hợp lệ");
    }

    const longest = Math.max(width, height);

    if (longest <= maxSide) {
        return {
            width: Math.round(width),
            height: Math.round(height),
        };
    }

    const scale = maxSide / longest;

    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    };
}

/**
 * Tạo kế hoạch nén từ chất lượng cao xuống thấp.
 *
 * Các bước mặc định:
 * 1600px / 0.8
 * 1600px / 0.65
 * 1280px / 0.65
 * 1024px / 0.6
 * 800px / 0.55
 */
export function shrinkPlan(
    width: number,
    height: number,
    maxSide = 1600,
    initialQuality = 0.8,
): ShrinkStep[] {
    if (
        !Number.isFinite(initialQuality) ||
        initialQuality <= 0 ||
        initialQuality > 1
    ) {
        throw new RangeError("Quality phải nằm trong khoảng (0, 1]");
    }

    const plans: [number, number][] = [
        [maxSide, initialQuality],
        [maxSide, Math.min(initialQuality, 0.65)],
        [Math.min(maxSide, 1280), 0.65],
        [Math.min(maxSide, 1024), 0.6],
        [Math.min(maxSide, 800), 0.55],
    ];

    return plans.map(([side, quality]) => ({
        ...fitWithin(width, height, side),
        quality,
    }));
}

/**
 * Ước tính số byte của Base64.
 */
export function base64Bytes(chars: number): number {
    if (!Number.isFinite(chars) || chars <= 0) {
        return 0;
    }

    return Math.floor((chars * 3) / 4);
}
