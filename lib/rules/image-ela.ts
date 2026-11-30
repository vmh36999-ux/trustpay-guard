
import "server-only";

import sharp from "sharp";

import type { ImgType } from "@/lib/image";
import { MAX_FORENSIC_IMAGE_BYTES } from "@/lib/imageLimits";

const MAX_ELA_PIXELS = 8_000_000;
const RECOMPRESSION_QUALITY = 90;
const HIGH_DIFFERENCE_THRESHOLD = 20;

export type ElaMetrics = {
    width: number;
    height: number;
    recompressionQuality: number;
    meanAbsoluteError: number;
    p95PixelDifference: number;
    highDifferencePixelRatio: number;
};

export type ElaAnalysis = {
    status: "measured" | "not_applicable" | "unavailable" | "error";
    message: string;
    metrics: ElaMetrics | null;
};

function result(
    status: ElaAnalysis["status"],
    message: string,
    metrics: ElaMetrics | null = null,
): ElaAnalysis {
    return { status, message, metrics };
}

/**
 * ELA chỉ áp dụng cho JPEG.
 *
 * Lưu ý:
 * - ELA không chứng minh ảnh thật hay giả.
 * - Không dùng các chỉ số này để tự động nâng risk level.
 * - Ảnh được xử lý trong RAM, không lưu ảnh gốc.
 */
export async function analyzeJpegEla(
    bytes: Uint8Array,
    mediaType: ImgType,
): Promise<ElaAnalysis> {
    if (!String(mediaType).toLowerCase().includes("jpeg")) {
        return result(
            "not_applicable",
            "ELA hiện chỉ áp dụng cho ảnh JPEG.",
        );
    }

    if (
        bytes.byteLength === 0 ||
        bytes.byteLength > MAX_FORENSIC_IMAGE_BYTES
    ) {
        return result(
            "unavailable",
            "Không thể phân tích ELA vì ảnh rỗng hoặc vượt giới hạn dung lượng.",
        );
    }

    try {
        const input = Buffer.from(bytes);

        const image = sharp(input, {
            limitInputPixels: MAX_ELA_PIXELS,
            failOn: "error",
        });

        const metadata = await image.metadata();

        if (
            metadata.format !== "jpeg" ||
            !metadata.width ||
            !metadata.height
        ) {
            return result(
                "unavailable",
                "Không đọc được cấu trúc JPEG hợp lệ để phân tích ELA.",
            );
        }

        const pixelCount = metadata.width * metadata.height;

        if (
            !Number.isSafeInteger(pixelCount) ||
            pixelCount <= 0 ||
            pixelCount > MAX_ELA_PIXELS
        ) {
            return result(
                "unavailable",
                "Ảnh vượt giới hạn kích thước xử lý ELA.",
            );
        }

        // Decode ảnh gốc về RGB.
        const original = await sharp(input, {
            limitInputPixels: MAX_ELA_PIXELS,
            failOn: "error",
        })
            .rotate()
            .toColourspace("srgb")
            .flatten({ background: "#ffffff" })
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });

        // Nén lại ảnh ở chất lượng cố định để so sánh.
        const recompressedBuffer = await sharp(input, {
            limitInputPixels: MAX_ELA_PIXELS,
            failOn: "error",
        })
            .rotate()
            .jpeg({
                quality: RECOMPRESSION_QUALITY,
                chromaSubsampling: "4:4:4",
            })
            .toBuffer();

        const recompressed = await sharp(recompressedBuffer, {
            limitInputPixels: MAX_ELA_PIXELS,
            failOn: "error",
        })
            .toColourspace("srgb")
            .flatten({ background: "#ffffff" })
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });

        if (
            original.info.width !== recompressed.info.width ||
            original.info.height !== recompressed.info.height ||
            original.info.channels !== 3 ||
            recompressed.info.channels !== 3 ||
            original.data.length !== recompressed.data.length
        ) {
            return result(
                "unavailable",
                "Không thể so sánh hai phiên bản ảnh có cùng kích thước.",
            );
        }

        const pixelTotal =
            original.info.width * original.info.height;

        if (
            pixelTotal <= 0 ||
            pixelTotal > MAX_ELA_PIXELS
        ) {
            return result(
                "unavailable",
                "Kích thước ảnh không phù hợp để tính toán ELA.",
            );
        }

        // Histogram lưu mức sai khác lớn nhất của từng pixel.
        // Cách này tránh phải tạo thêm một mảng hàng triệu phần tử.
        const histogram = new Uint32Array(256);

        let absoluteErrorSum = 0;
        let highDifferencePixels = 0;

        for (
            let i = 0;
            i < original.data.length;
            i += 3
        ) {
            const redDifference = Math.abs(
                original.data[i] - recompressed.data[i],
            );

            const greenDifference = Math.abs(
                original.data[i + 1] - recompressed.data[i + 1],
            );

            const blueDifference = Math.abs(
                original.data[i + 2] - recompressed.data[i + 2],
            );

            absoluteErrorSum +=
                redDifference +
                greenDifference +
                blueDifference;

            const maxDifference = Math.max(
                redDifference,
                greenDifference,
                blueDifference,
            );

            histogram[maxDifference]++;

            if (maxDifference >= HIGH_DIFFERENCE_THRESHOLD) {
                highDifferencePixels++;
            }
        }

        const channelTotal = original.data.length;

        const meanAbsoluteError =
            absoluteErrorSum / channelTotal;

        // Percentile 95 theo mức sai khác lớn nhất trên mỗi pixel.
        const p95Target = Math.ceil(pixelTotal * 0.95);

        let accumulated = 0;
        let p95PixelDifference = 0;

        for (let difference = 0; difference < 256; difference++) {
            accumulated += histogram[difference];

            if (accumulated >= p95Target) {
                p95PixelDifference = difference;
                break;
            }
        }

        const highDifferencePixelRatio =
            highDifferencePixels / pixelTotal;

        return result(
            "measured",
            "Đã hoàn tất đo sai khác sau khi nén lại JPEG. Kết quả chỉ mang tính tham khảo.",
            {
                width: original.info.width,
                height: original.info.height,
                recompressionQuality: RECOMPRESSION_QUALITY,
                meanAbsoluteError: Number(
                    meanAbsoluteError.toFixed(4),
                ),
                p95PixelDifference,
                highDifferencePixelRatio: Number(
                    highDifferencePixelRatio.toFixed(6),
                ),
            },
        );
    } catch {
        return result(
            "error",
            "Không thể phân tích ELA do lỗi đọc hoặc xử lý ảnh.",
        );
    }
}
