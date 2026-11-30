
import type { ImgType } from "@/lib/image";
import { sniffImageBytes } from "@/lib/image";

/**
 * Báo cáo phân tích ảnh.
 *
 * Chỉ kiểm tra cấu trúc container và metadata cơ bản.
 * Không giải mã toàn bộ pixel và không kết luận ảnh giả.
 */
export type ImageForensicsReport = {
    format: ImgType;
    validationScope: "container-only";
    structureValid: boolean;
    structureIssues: string[];
    metadata: {
        exifPresent: boolean;
        xmpPresent: boolean;
        softwareFieldPresent: boolean;
        knownEditorMentioned: boolean;
    };
    observations: string[];
};

type MetadataState = {
    exifPresent: boolean;
    xmpPresent: boolean;
    softwareFieldPresent: boolean;
    knownEditorMentioned: boolean;
};

type StructureResult = {
    valid: boolean;
    issues: string[];
};

const EDITOR_NAMES = [
    "adobe photoshop",
    "photoshop",
    "lightroom",
    "gimp",
    "picsart",
    "snapseed",
    "canva",
    "pixlr",
    "affinity photo",
    "photopea",
    "paint.net",
];

const EXIF_PREFIX = "Exif\u0000\u0000";
const XMP_PREFIX = "http://ns.adobe.com/xap/1.0/\u0000";

function ascii(
    bytes: Uint8Array,
    start: number,
    end: number,
): string {
    return new TextDecoder("latin1").decode(
        bytes.subarray(start, end),
    );
}

function startsWithAscii(
    bytes: Uint8Array,
    start: number,
    value: string,
): boolean {
    if (start + value.length > bytes.length) {
        return false;
    }

    return ascii(
        bytes,
        start,
        start + value.length,
    ) === value;
}

function readU16BE(
    bytes: Uint8Array,
    offset: number,
): number | null {
    if (offset < 0 || offset + 2 > bytes.length) {
        return null;
    }

    return (bytes[offset] << 8) | bytes[offset + 1];
}

function readU16LE(
    bytes: Uint8Array,
    offset: number,
): number | null {
    if (offset < 0 || offset + 2 > bytes.length) {
        return null;
    }

    return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32BE(
    bytes: Uint8Array,
    offset: number,
): number | null {
    if (offset < 0 || offset + 4 > bytes.length) {
        return null;
    }

    return (
        bytes[offset] * 0x1000000 +
        (bytes[offset + 1] << 16) +
        (bytes[offset + 2] << 8) +
        bytes[offset + 3]
    ) >>> 0;
}

function readU32LE(
    bytes: Uint8Array,
    offset: number,
): number | null {
    if (offset < 0 || offset + 4 > bytes.length) {
        return null;
    }

    return (
        bytes[offset] +
        (bytes[offset + 1] << 8) +
        (bytes[offset + 2] << 16) +
        (bytes[offset + 3] * 0x1000000)
    ) >>> 0;
}

function hasKnownEditor(value: string): boolean {
    const normalized = value.toLowerCase();

    return EDITOR_NAMES.some((name) =>
        normalized.includes(name),
    );
}

function recordSoftware(
    value: string,
    metadata: MetadataState,
): void {
    const normalized = value
        .replace(/\0/g, "")
        .trim();

    if (!normalized) return;

    metadata.softwareFieldPresent = true;

    if (hasKnownEditor(normalized)) {
        metadata.knownEditorMentioned = true;
    }
}

/**
 * Đọc EXIF TIFF IFD0 để tìm tag Software (0x0131).
 *
 * Không đọc GPS hoặc các thông tin định danh khác.
 * Offset và số lượng entry đều được giới hạn trước khi đọc.
 */
function inspectExif(
    payload: Uint8Array,
    metadata: MetadataState,
): void {
    metadata.exifPresent = true;

    const tiffStart = startsWithAscii(
        payload,
        0,
        EXIF_PREFIX,
    )
        ? 6
        : 0;

    if (tiffStart + 8 > payload.length) {
        return;
    }

    const byteOrder = ascii(
        payload,
        tiffStart,
        tiffStart + 2,
    );

    const littleEndian = byteOrder === "II";

    if (
        !littleEndian &&
        byteOrder !== "MM"
    ) {
        return;
    }

    const get16 = (offset: number) =>
        littleEndian
            ? readU16LE(payload, offset)
            : readU16BE(payload, offset);

    const get32 = (offset: number) =>
        littleEndian
            ? readU32LE(payload, offset)
            : readU32BE(payload, offset);

    const magic = get16(tiffStart + 2);

    if (magic !== 42) {
        return;
    }

    const ifdOffset = get32(tiffStart + 4);

    if (ifdOffset === null) {
        return;
    }

    const ifdStart = tiffStart + ifdOffset;

    const entryCount = get16(ifdStart);

    if (
        entryCount === null ||
        entryCount > 512 ||
        ifdStart + 2 + entryCount * 12 + 4 >
        payload.length
    ) {
        return;
    }

    for (let i = 0; i < entryCount; i++) {
        const entryOffset = ifdStart + 2 + i * 12;

        const tag = get16(entryOffset);
        const type = get16(entryOffset + 2);
        const valueCount = get32(entryOffset + 4);

        // 0x0131 = Software; TIFF ASCII type = 2.
        if (
            tag !== 0x0131 ||
            type !== 2 ||
            valueCount === null ||
            valueCount === 0 ||
            valueCount > 8192
        ) {
            continue;
        }

        let valueOffset: number;

        if (valueCount <= 4) {
            valueOffset = entryOffset + 8;
        } else {
            const relativeOffset = get32(entryOffset + 8);

            if (relativeOffset === null) {
                continue;
            }

            valueOffset = tiffStart + relativeOffset;
        }

        if (
            valueOffset < 0 ||
            valueOffset + valueCount > payload.length
        ) {
            continue;
        }

        const software = ascii(
            payload,
            valueOffset,
            valueOffset + valueCount,
        );

        recordSoftware(software, metadata);
    }
}

/**
 * Chỉ đọc CreatorTool trong XMP, không giữ nguyên XMP.
 */
function inspectXmp(
    payload: Uint8Array,
    metadata: MetadataState,
): void {
    metadata.xmpPresent = true;

    // Không giải mã metadata vượt quá 256 KB.
    const text = new TextDecoder("utf-8").decode(
        payload.subarray(0, 256 * 1024),
    );

    const attribute = text.match(
        /(?:xmp:)?CreatorTool\s*=\s*["']([^"']{1,256})["']/i,
    );

    const element = text.match(
        /<(?:\w+:)?CreatorTool[^>]*>([^<]{1,256})<\/(?:\w+:)?CreatorTool>/i,
    );

    const value = attribute?.[1] ?? element?.[1];

    if (value) {
        recordSoftware(value, metadata);
    }
}

function inspectPngText(
    chunkType: string,
    payload: Uint8Array,
    metadata: MetadataState,
): void {
    if (
        chunkType !== "tEXt" &&
        chunkType !== "iTXt"
    ) {
        return;
    }

    const separator = payload.indexOf(0);

    if (separator < 0) {
        return;
    }

    const keyword = ascii(
        payload,
        0,
        separator,
    );

    const normalizedKeyword = keyword.toLowerCase();

    if (normalizedKeyword === "software" && chunkType === "tEXt") {
        recordSoftware(
            ascii(payload, separator + 1, payload.length),
            metadata,
        );

        return;
    }

    if (
        normalizedKeyword === "xml:com.adobe.xmp"
    ) {
        inspectXmp(payload.subarray(separator + 1), metadata);
        return;
    }

    if (chunkType === "iTXt") {
        const text = new TextDecoder("utf-8").decode(
            payload.subarray(0, 256 * 1024),
        );

        if (/xmpmeta|CreatorTool/i.test(text)) {
            inspectXmp(payload, metadata);
        }
    }
}

/**
 * CRC-32 theo PNG specification.
 */
function crc32(
    bytes: Uint8Array,
    start: number,
    end: number,
): number {
    let crc = 0xffffffff;

    for (let i = start; i < end; i++) {
        crc ^= bytes[i];

        for (let bit = 0; bit < 8; bit++) {
            crc =
                (crc >>> 1) ^
                ((crc & 1) ? 0xedb88320 : 0);
        }
    }

    return (crc ^ 0xffffffff) >>> 0;
}

function inspectJpeg(
    bytes: Uint8Array,
    metadata: MetadataState,
): StructureResult {
    const issues: string[] = [];

    if (
        bytes.length < 4 ||
        bytes[0] !== 0xff ||
        bytes[1] !== 0xd8
    ) {
        return {
            valid: false,
            issues: ["Thiếu JPEG SOI marker."],
        };
    }

    let offset = 2;
    let hasFrame = false;

    while (offset < bytes.length) {
        if (bytes[offset] !== 0xff) {
            issues.push("JPEG marker sequence không hợp lệ.");
            break;
        }

        // Bỏ qua các byte FF lặp.
        while (
            offset < bytes.length &&
            bytes[offset] === 0xff
        ) {
            offset++;
        }

        if (offset >= bytes.length) break;

        const marker = bytes[offset++];

        if (marker === 0x00 || marker === 0xd8) {
            issues.push("JPEG chứa marker không hợp lệ.");
            break;
        }

        // Marker độc lập không có trường length.
        if (
            marker === 0x01 ||
            (marker >= 0xd0 && marker <= 0xd7)
        ) {
            continue;
        }

        const segmentLength = readU16BE(
            bytes,
            offset,
        );

        if (
            segmentLength === null ||
            segmentLength < 2 ||
            offset + segmentLength > bytes.length
        ) {
            issues.push("JPEG segment vượt ngoài dữ liệu ảnh.");
            break;
        }

        const payloadStart = offset + 2;
        const payloadEnd = offset + segmentLength;

        // APP1: EXIF hoặc XMP.
        if (marker === 0xe1) {
            const payload = bytes.subarray(
                payloadStart,
                payloadEnd,
            );

            if (
                startsWithAscii(payload, 0, EXIF_PREFIX)
            ) {
                inspectExif(payload, metadata);
            } else if (
                startsWithAscii(payload, 0, XMP_PREFIX)
            ) {
                inspectXmp(
                    payload.subarray(XMP_PREFIX.length),
                    metadata,
                );
            }
        }

        // SOF: kiểm tra frame header và kích thước.
        const isSof =
            (marker >= 0xc0 && marker <= 0xc3) ||
            (marker >= 0xc5 && marker <= 0xc7) ||
            (marker >= 0xc9 && marker <= 0xcb) ||
            (marker >= 0xcd && marker <= 0xcf);

        if (isSof) {
            if (segmentLength < 11) {
                issues.push("JPEG SOF segment quá ngắn.");
                break;
            }

            const height = readU16BE(
                bytes,
                payloadStart + 1,
            );

            const width = readU16BE(
                bytes,
                payloadStart + 3,
            );

            const components = bytes[payloadStart + 5];

            if (
                !height ||
                !width ||
                !components ||
                segmentLength !== 8 + 3 * components
            ) {
                issues.push("JPEG frame header không hợp lệ.");
                break;
            }

            hasFrame = true;
        }

        // SOS: bắt đầu dữ liệu scan.
        if (marker === 0xda) {
            const components = bytes[payloadStart];

            if (
                !hasFrame ||
                !components ||
                segmentLength !== 6 + 2 * components
            ) {
                issues.push("JPEG scan header không hợp lệ.");
                break;
            }

            const scanStart = payloadEnd;

            // EOI phải tồn tại sau phần scan data.
            let eoi = -1;

            for (
                let i = scanStart;
                i + 1 < bytes.length;
                i++
            ) {
                if (
                    bytes[i] === 0xff &&
                    bytes[i + 1] === 0xd9
                ) {
                    eoi = i;
                }
            }

            if (
                scanStart >= bytes.length ||
                eoi < scanStart
            ) {
                issues.push("JPEG thiếu scan data hoặc EOI marker.");
                break;
            }

            return {
                valid: true,
                issues: [],
            };
        }

        offset = payloadEnd;
    }

    if (issues.length === 0) {
        issues.push("JPEG thiếu frame hoặc scan segment hoàn chỉnh.");
    }

    return {
        valid: false,
        issues,
    };
}

function inspectPng(
    bytes: Uint8Array,
    metadata: MetadataState,
): StructureResult {
    const signature = [
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a,
    ];

    if (
        bytes.length < 20 ||
        signature.some((value, index) =>
            bytes[index] !== value
        )
    ) {
        return {
            valid: false,
            issues: ["PNG signature hoặc header không hợp lệ."],
        };
    }

    let offset = 8;
    let hasHeader = false;
    let hasImageData = false;

    while (offset < bytes.length) {
        if (offset + 12 > bytes.length) {
            return {
                valid: false,
                issues: ["PNG chunk header bị thiếu hoặc bị cắt."],
            };
        }

        const length = readU32BE(bytes, offset);
        if (length === null || length > 0x7fffffff) {
            return {
                valid: false,
                issues: ["PNG chunk length không hợp lệ."],
            };
        }

        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        const chunkEnd = dataEnd + 4;

        if (
            dataEnd < dataStart ||
            chunkEnd > bytes.length
        ) {
            return {
                valid: false,
                issues: ["PNG chunk vượt ngoài kích thước file."],
            };
        }

        const chunkType = ascii(
            bytes,
            offset + 4,
            offset + 8,
        );

        const expectedCrc = readU32BE(bytes, dataEnd);
        const actualCrc = crc32(
            bytes,
            offset + 4,
            dataEnd,
        );

        if (expectedCrc !== actualCrc) {
            return {
                valid: false,
                issues: [`PNG CRC không khớp ở chunk ${chunkType}.`],
            };
        }

        const payload = bytes.subarray(
            dataStart,
            dataEnd,
        );

        if (!hasHeader) {
            if (
                chunkType !== "IHDR" ||
                length !== 13
            ) {
                return {
                    valid: false,
                    issues: ["PNG phải bắt đầu bằng IHDR hợp lệ."],
                };
            }

            const width = readU32BE(payload, 0);
            const height = readU32BE(payload, 4);

            if (!width || !height) {
                return {
                    valid: false,
                    issues: ["PNG có kích thước ảnh không hợp lệ."],
                };
            }

            hasHeader = true;
        } else if (chunkType === "IHDR") {
            return {
                valid: false,
                issues: ["PNG chứa nhiều hơn một IHDR."],
            };
        }

        if (chunkType === "IDAT") {
            hasImageData = true;
        }

        if (chunkType === "eXIf") {
            inspectExif(payload, metadata);
        }

        inspectPngText(
            chunkType,
            payload,
            metadata,
        );

        if (chunkType === "IEND") {
            if (length !== 0 || !hasImageData) {
                return {
                    valid: false,
                    issues: ["PNG IEND hoặc IDAT không hợp lệ."],
                };
            }

            if (chunkEnd !== bytes.length) {
                return {
                    valid: false,
                    issues: ["PNG có dữ liệu nằm sau IEND."],
                };
            }

            return {
                valid: true,
                issues: [],
            };
        }

        offset = chunkEnd;
    }

    return {
        valid: false,
        issues: ["PNG thiếu IEND hoặc kết thúc không đầy đủ."],
    };
}

function inspectWebp(
    bytes: Uint8Array,
    metadata: MetadataState,
): StructureResult {
    if (
        bytes.length < 12 ||
        ascii(bytes, 0, 4) !== "RIFF" ||
        ascii(bytes, 8, 12) !== "WEBP"
    ) {
        return {
            valid: false,
            issues: ["WebP RIFF header không hợp lệ."],
        };
    }

    const riffSize = readU32LE(bytes, 4);

    if (riffSize === null || riffSize < 4) {
        return {
            valid: false,
            issues: ["WebP RIFF size không hợp lệ."],
        };
    }

    const riffEnd = 8 + riffSize;

    if (riffEnd > bytes.length || riffEnd < 12) {
        return {
            valid: false,
            issues: ["WebP RIFF container bị cắt hoặc thiếu dữ liệu."],
        };
    }

    let offset = 12;
    let hasImageData = false;

    while (offset < riffEnd) {
        if (offset + 8 > riffEnd) {
            return {
                valid: false,
                issues: ["WebP chunk header bị thiếu."],
            };
        }

        const chunkType = ascii(
            bytes,
            offset,
            offset + 4,
        );

        const chunkSize = readU32LE(
            bytes,
            offset + 4,
        );

        if (chunkSize === null) {
            return {
                valid: false,
                issues: ["WebP chunk size không hợp lệ."],
            };
        }

        const payloadStart = offset + 8;
        const payloadEnd = payloadStart + chunkSize;
        const paddedEnd = payloadEnd + (chunkSize % 2);

        if (
            payloadEnd < payloadStart ||
            paddedEnd > riffEnd
        ) {
            return {
                valid: false,
                issues: [`WebP chunk ${chunkType} vượt giới hạn RIFF.`],
            };
        }

        const payload = bytes.subarray(
            payloadStart,
            payloadEnd,
        );

        if (
            chunkType === "VP8 " ||
            chunkType === "VP8L" ||
            chunkType === "ANMF"
        ) {
            hasImageData = true;
        }

        if (chunkType === "EXIF") {
            inspectExif(payload, metadata);
        }

        if (chunkType === "XMP ") {
            inspectXmp(payload, metadata);
        }

        offset = paddedEnd;
    }

    if (offset !== riffEnd || !hasImageData) {
        return {
            valid: false,
            issues: ["WebP thiếu chunk ảnh hoặc kết thúc không hợp lệ."],
        };
    }

    return {
        valid: true,
        issues: [],
    };
}

function buildObservations(
    structure: StructureResult,
    metadata: MetadataState,
): string[] {
    const observations: string[] = [];

    if (!structure.valid) {
        observations.push(
            "Không thể xác nhận cấu trúc container ảnh hợp lệ. Dữ liệu có thể bị thiếu, hỏng hoặc không nhất quán.",
        );

        return observations;
    }

    if (
        !metadata.exifPresent &&
        !metadata.xmpPresent &&
        !metadata.softwareFieldPresent
    ) {
        observations.push(
            "Không tìm thấy EXIF/XMP hoặc trường phần mềm có thể đọc được. Việc thiếu metadata không chứng minh ảnh đã bị chỉnh sửa.",
        );
    }

    if (metadata.exifPresent) {
        observations.push("Ảnh có chứa metadata EXIF.");
    }

    if (metadata.xmpPresent) {
        observations.push("Ảnh có chứa metadata XMP.");
    }

    if (metadata.softwareFieldPresent) {
        observations.push(
            "Metadata có trường thông tin phần mềm xử lý ảnh.",
        );
    }

    if (metadata.knownEditorMentioned) {
        observations.push(
            "Metadata ghi nhận tên một phần mềm chỉnh sửa ảnh. Đây không phải bằng chứng bill giả.",
        );
    }

    return observations;
}

/**
 * Phân tích cấu trúc container và metadata cơ bản.
 *
 * Không giải mã pixel.
 * Không lưu metadata thô.
 * Không tự kết luận ảnh giả.
 */
export function inspectImageForensics(
    bytes: Uint8Array,
    expectedFormat: ImgType,
): ImageForensicsReport {
    const detectedFormat = sniffImageBytes(bytes);

    const metadata: MetadataState = {
        exifPresent: false,
        xmpPresent: false,
        softwareFieldPresent: false,
        knownEditorMentioned: false,
    };

    let structure: StructureResult;

    if (detectedFormat !== expectedFormat) {
        structure = {
            valid: false,
            issues: [
                "Magic bytes không khớp định dạng ảnh đã khai báo.",
            ],
        };
    } else {
        switch (expectedFormat) {
            case "image/jpeg":
                structure = inspectJpeg(bytes, metadata);
                break;

            case "image/png":
                structure = inspectPng(bytes, metadata);
                break;

            case "image/webp":
                structure = inspectWebp(bytes, metadata);
                break;
        }
    }

    return {
        format: expectedFormat,
        validationScope: "container-only",
        structureValid: structure.valid,
        structureIssues: structure.issues,
        metadata: {
            ...metadata,
        },
        observations: buildObservations(
            structure,
            metadata,
        ),
    };
}
