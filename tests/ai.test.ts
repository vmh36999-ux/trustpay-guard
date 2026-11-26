
import { describe, expect, it } from "vitest";
import { normalizeToolInput } from "../lib/ai/normalize";

describe("normalizeToolInput", () => {
    it("giữ nguyên risk_level và scam_type", () => {
        const input = {
            risk_level: "dangerous",
            scam_type: "impersonate_bank",
        };

        const result = normalizeToolInput(input) as typeof input;

        expect(result.risk_level).toBe("dangerous");
        expect(result.scam_type).toBe("impersonate_bank");
    });

    it("cắt headline, share_message và limitations theo giới hạn", () => {
        const input = {
            headline: "A".repeat(200),
            share_message: "B".repeat(700),
            limitations: "C".repeat(300),
        };

        const result = normalizeToolInput(input) as Record<string, unknown>;

        expect((result.headline as string).length).toBe(160);
        expect((result.share_message as string).length).toBe(600);
        expect((result.limitations as string).length).toBe(240);
    });

    it("giới hạn số lượng và độ dài phần tử trong các danh sách", () => {
        const input = {
            reasons: Array.from({ length: 8 }, () => "R".repeat(450)),
            actions: Array.from({ length: 8 }, () => "A".repeat(450)),
            evidence_used: Array.from({ length: 12 }, () => "E".repeat(350)),
        };

        const result = normalizeToolInput(input) as Record<string, string[]>;

        expect(result.reasons).toHaveLength(5);
        expect(result.actions).toHaveLength(5);
        expect(result.evidence_used).toHaveLength(10);

        expect(result.reasons[0]).toHaveLength(400);
        expect(result.actions[0]).toHaveLength(400);
        expect(result.evidence_used[0]).toHaveLength(300);
    });

    it("loại bỏ phần tử không phải string và chuỗi rỗng", () => {
        const input = {
            reasons: ["Có dấu hiệu bất thường", "", 123, null, "Cần xác minh"],
        };

        const result = normalizeToolInput(input) as Record<string, unknown>;

        expect(result.reasons).toEqual([
            "Có dấu hiệu bất thường",
            "Cần xác minh",
        ]);
    });

    it("giới hạn confidence trong khoảng 0 đến 1", () => {
        const low = normalizeToolInput({ confidence: -0.5 }) as {
            confidence: number;
        };
        const high = normalizeToolInput({ confidence: 1.5 }) as {
            confidence: number;
        };

        expect(low.confidence).toBe(0);
        expect(high.confidence).toBe(1);
    });

    it("xóa extracted khi không có dữ liệu hữu ích", () => {
        const input = {
            extracted: {
                amount: "",
                sender: null,
                receiver: 123,
            },
        };

        const result = normalizeToolInput(input) as Record<string, unknown>;

        expect(result).not.toHaveProperty("extracted");
    });

    it("chỉ giữ các trường extracted được cho phép", () => {
        const input = {
            extracted: {
                amount: "500000",
                sender: "Nguyen Van A",
                unknown_field: "unexpected",
            },
        };

        const result = normalizeToolInput(input) as {
            extracted: Record<string, unknown>;
        };

        expect(result.extracted).toEqual({
            amount: "500000",
            sender: "Nguyen Van A",
            receiver: null,
            bank_name: null,
            account_hint: null,
            txn_time: null,
            txn_id: null,
            unreadable_fields: [],
            not_detected_fields: [],
        });
    });

    it("trả về nguyên giá trị nếu input không phải object hợp lệ", () => {
        expect(normalizeToolInput(null)).toBeNull();
        expect(normalizeToolInput("invalid")).toBe("invalid");
        expect(normalizeToolInput(123)).toBe(123);
        expect(normalizeToolInput(["value"])).toEqual(["value"]);
    });

    it("không sửa object đầu vào", () => {
        const input = {
            headline: "  Cảnh báo giao dịch  ",
            confidence: 1.5,
        };

        const original = structuredClone(input);

        normalizeToolInput(input);

        expect(input).toEqual(original);
    });
});
