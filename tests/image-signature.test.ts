
import { describe, expect, it } from "vitest";

import {
    sniffImageBytes,
    sniffImageType,
} from "@/lib/image";

describe("sniffImageBytes", () => {
    it("nhận diện JPEG", () => {
        const bytes = new Uint8Array([
            0xff, 0xd8, 0xff,
            0xe0, 0x00, 0x10,
            0x4a, 0x46, 0x49, 0x46,
            0x00, 0x01,
        ]);

        expect(sniffImageBytes(bytes)).toBe("image/jpeg");
    });

    it("nhận diện PNG", () => {
        const bytes = new Uint8Array([
            0x89, 0x50, 0x4e, 0x47,
            0x0d, 0x0a, 0x1a, 0x0a,
            0x00, 0x00, 0x00, 0x0d,
        ]);

        expect(sniffImageBytes(bytes)).toBe("image/png");
    });

    it("nhận diện WebP", () => {
        const bytes = new Uint8Array([
            0x52, 0x49, 0x46, 0x46,
            0x24, 0x00, 0x00, 0x00,
            0x57, 0x45, 0x42, 0x50,
        ]);

        expect(sniffImageBytes(bytes)).toBe("image/webp");
    });

    it("từ chối dữ liệu không phải ảnh hỗ trợ", () => {
        const bytes = new Uint8Array([
            0x00, 0x01, 0x02, 0x03,
            0x04, 0x05, 0x06, 0x07,
            0x08, 0x09, 0x0a, 0x0b,
        ]);

        expect(sniffImageBytes(bytes)).toBeNull();
    });

    it("từ chối dữ liệu quá ngắn", () => {
        expect(
            sniffImageBytes(new Uint8Array([0xff, 0xd8, 0xff])),
        ).toBeNull();
    });
});

describe("sniffImageType", () => {
    it("vẫn nhận diện Base64 JPEG như luồng cũ", () => {
        const bytes = new Uint8Array([
            0xff, 0xd8, 0xff,
            0xe0, 0x00, 0x10,
            0x4a, 0x46, 0x49, 0x46,
            0x00, 0x01,
        ]);

        const base64 = Buffer.from(bytes).toString("base64");

        expect(sniffImageType(base64)).toBe("image/jpeg");
    });
});
