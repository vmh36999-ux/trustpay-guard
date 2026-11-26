
import { describe, it, expect } from "vitest";

import {
    fitWithin,
    shrinkPlan,
    base64Bytes,
} from "@/lib/imageMath";

describe("fitWithin", () => {
    it("không phóng to ảnh nhỏ", () => {
        expect(
            fitWithin(800, 600, 1600),
        ).toEqual({
            width: 800,
            height: 600,
        });
    });

    it("thu nhỏ ảnh ngang và giữ tỷ lệ", () => {
        expect(
            fitWithin(4000, 2000, 1600),
        ).toEqual({
            width: 1600,
            height: 800,
        });
    });

    it("thu nhỏ ảnh dọc và giữ tỷ lệ", () => {
        expect(
            fitWithin(1200, 2400, 1600),
        ).toEqual({
            width: 800,
            height: 1600,
        });
    });

    it("từ chối kích thước không hợp lệ", () => {
        expect(() => fitWithin(0, 600, 1600)).toThrow(
            RangeError,
        );
    });
});

describe("shrinkPlan", () => {
    it("tạo đúng 5 mức nén mặc định", () => {
        const result = shrinkPlan(4000, 2000);

        expect(result).toEqual([
            { width: 1600, height: 800, quality: 0.8 },
            { width: 1600, height: 800, quality: 0.65 },
            { width: 1280, height: 640, quality: 0.65 },
            { width: 1024, height: 512, quality: 0.6 },
            { width: 800, height: 400, quality: 0.55 },
        ]);
    });

    it("từ chối quality không hợp lệ", () => {
        expect(() =>
            shrinkPlan(4000, 2000, 1600, 1.5),
        ).toThrow(RangeError);
    });
});

describe("base64Bytes", () => {
    it("ước tính dung lượng Base64", () => {
        expect(base64Bytes(1000)).toBe(750);
    });

    it("trả về 0 khi số ký tự không hợp lệ", () => {
        expect(base64Bytes(-10)).toBe(0);
    });
});
