
import { describe, expect, it } from "vitest";

import {
    inspectImageForensics,
} from "@/lib/rules/image-forensics";

const encoder = new TextEncoder();

function concat(...parts: Uint8Array[]): Uint8Array {
    const length = parts.reduce(
        (sum, part) => sum + part.length,
        0,
    );

    const output = new Uint8Array(length);
    let offset = 0;

    for (const part of parts) {
        output.set(part, offset);
        offset += part.length;
    }

    return output;
}

function u16be(value: number): Uint8Array {
    return new Uint8Array([
        (value >>> 8) & 0xff,
        value & 0xff,
    ]);
}

function u32be(value: number): Uint8Array {
    return new Uint8Array([
        (value >>> 24) & 0xff,
        (value >>> 16) & 0xff,
        (value >>> 8) & 0xff,
        value & 0xff,
    ]);
}

function u32le(value: number): Uint8Array {
    return new Uint8Array([
        value & 0xff,
        (value >>> 8) & 0xff,
        (value >>> 16) & 0xff,
        (value >>> 24) & 0xff,
    ]);
}

function crc32(bytes: Uint8Array): number {
    let crc = 0xffffffff;

    for (const byte of bytes) {
        crc ^= byte;

        for (let bit = 0; bit < 8; bit++) {
            crc =
                (crc >>> 1) ^
                ((crc & 1) ? 0xedb88320 : 0);
        }
    }

    return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(
    name: string,
    data: Uint8Array,
): Uint8Array {
    const type = encoder.encode(name);
    const checksumInput = concat(type, data);

    return concat(
        u32be(data.length),
        type,
        data,
        u32be(crc32(checksumInput)),
    );
}

function makePngWithSoftware(): Uint8Array {
    const signature = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    const ihdr = new Uint8Array([
        0, 0, 0, 1,
        0, 0, 0, 1,
        8, 6, 0, 0, 0,
    ]);

    const software = encoder.encode(
        "Software\u0000Canva",
    );

    return concat(
        signature,
        pngChunk("IHDR", ihdr),
        pngChunk("tEXt", software),
        pngChunk("IDAT", new Uint8Array([0x00])),
        pngChunk("IEND", new Uint8Array()),
    );
}

function makeExifTiff(software: string): Uint8Array {
    const value = encoder.encode(`${software}\u0000`);
    const output = new Uint8Array(26 + value.length);

    // TIFF little-endian header.
    output.set([0x49, 0x49, 0x2a, 0x00], 0);

    // IFD0 offset = 8.
    output.set([0x08, 0x00, 0x00, 0x00], 4);

    // IFD0 có một entry.
    output.set([0x01, 0x00], 8);

    // Tag Software = 0x0131.
    output.set([0x31, 0x01], 10);

    // TIFF ASCII = 2.
    output.set([0x02, 0x00], 12);

    // Value count.
    output.set(
        [
            value.length & 0xff,
            (value.length >>> 8) & 0xff,
            (value.length >>> 16) & 0xff,
            (value.length >>> 24) & 0xff,
        ],
        14,
    );

    // Value offset = 26.
    output.set([0x1a, 0x00, 0x00, 0x00], 18);

    // Next IFD = 0.
    output.set([0, 0, 0, 0], 22);

    output.set(value, 26);

    return output;
}

function jpegSegment(
    marker: number,
    payload: Uint8Array,
): Uint8Array {
    return concat(
        new Uint8Array([0xff, marker]),
        u16be(payload.length + 2),
        payload,
    );
}

function makeJpegWithExif(): Uint8Array {
    const exif = concat(
        encoder.encode("Exif\u0000\u0000"),
        makeExifTiff("Adobe Photoshop"),
    );

    const sof = new Uint8Array([
        8,
        0, 1,
        0, 1,
        1,
        1, 0x11, 0,
    ]);

    const sos = new Uint8Array([
        1,
        1, 0,
        0, 63, 0,
    ]);

    return concat(
        new Uint8Array([0xff, 0xd8]),
        jpegSegment(0xe1, exif),
        jpegSegment(0xc0, sof),
        jpegSegment(0xda, sos),
        new Uint8Array([
            0x11, 0xff, 0x00, 0x22,
            0xff, 0xd9,
        ]),
    );
}

function webpChunk(
    name: string,
    data: Uint8Array,
): Uint8Array {
    const padding = data.length % 2
        ? new Uint8Array([0])
        : new Uint8Array();

    return concat(
        encoder.encode(name),
        u32le(data.length),
        data,
        padding,
    );
}

function makeWebpWithMetadata(): Uint8Array {
    const chunks = concat(
        webpChunk("VP8 ", new Uint8Array(10)),
        webpChunk(
            "EXIF",
            makeExifTiff("Adobe Photoshop"),
        ),
        webpChunk(
            "XMP ",
            encoder.encode(
                '<x:xmpmeta><xmp:CreatorTool>Adobe Photoshop</xmp:CreatorTool></x:xmpmeta>',
            ),
        ),
    );

    const body = concat(
        encoder.encode("WEBP"),
        chunks,
    );

    return concat(
        encoder.encode("RIFF"),
        u32le(body.length),
        body,
    );
}

describe("inspectImageForensics", () => {
    it("nhận diện JPEG có cấu trúc marker hợp lệ", () => {
        const report = inspectImageForensics(
            makeJpegWithExif(),
            "image/jpeg",
        );

        expect(report.structureValid).toBe(true);
        expect(report.metadata.exifPresent).toBe(true);
        expect(report.metadata.softwareFieldPresent).toBe(true);
        expect(report.metadata.knownEditorMentioned).toBe(true);
    });

    it("phát hiện JPEG thiếu EOI", () => {
        const jpeg = makeJpegWithExif().slice(0, -2);

        const report = inspectImageForensics(
            jpeg,
            "image/jpeg",
        );

        expect(report.structureValid).toBe(false);
    });

    it("đọc trường Software từ PNG tEXt", () => {
        const report = inspectImageForensics(
            makePngWithSoftware(),
            "image/png",
        );

        expect(report.structureValid).toBe(true);
        expect(report.metadata.softwareFieldPresent).toBe(true);
        expect(report.metadata.knownEditorMentioned).toBe(true);
    });

    it("phát hiện PNG CRC không khớp", () => {
        const png = makePngWithSoftware();

        // Thay đổi một byte trong nội dung PNG.
        png[41] ^= 0x01;

        const report = inspectImageForensics(
            png,
            "image/png",
        );

        expect(report.structureValid).toBe(false);
        expect(report.structureIssues[0]).toContain("CRC");
    });

    it("phân tích EXIF và XMP trong WebP", () => {
        const report = inspectImageForensics(
            makeWebpWithMetadata(),
            "image/webp",
        );

        expect(report.structureValid).toBe(true);
        expect(report.metadata.exifPresent).toBe(true);
        expect(report.metadata.xmpPresent).toBe(true);
        expect(report.metadata.knownEditorMentioned).toBe(true);
    });

    it("không kết luận ảnh giả chỉ vì thiếu metadata", () => {
        const minimalJpeg = concat(
            new Uint8Array([0xff, 0xd8]),
            jpegSegment(
                0xc0,
                new Uint8Array([
                    8, 0, 1, 0, 1, 1, 1, 0x11, 0,
                ]),
            ),
            jpegSegment(
                0xda,
                new Uint8Array([1, 1, 0, 0, 63, 0]),
            ),
            new Uint8Array([0x11, 0x22, 0xff, 0xd9]),
        );

        const report = inspectImageForensics(
            minimalJpeg,
            "image/jpeg",
        );

        expect(report.structureValid).toBe(true);
        expect(report.metadata.exifPresent).toBe(false);
        expect(report.metadata.xmpPresent).toBe(false);

        expect(
            report.observations.some((item) =>
                item.includes("không chứng minh ảnh đã bị chỉnh sửa"),
            ),
        ).toBe(true);
    });

    it("từ chối khi magic bytes không khớp định dạng khai báo", () => {
        const report = inspectImageForensics(
            makeWebpWithMetadata(),
            "image/jpeg",
        );

        expect(report.structureValid).toBe(false);
        expect(report.structureIssues).toContain(
            "Magic bytes không khớp định dạng ảnh đã khai báo.",
        );
    });
});
