
import { describe, expect, it } from "vitest";
import { fallbackFromRules } from "../lib/ai/fallback";
import { AnalysisSchema } from "../lib/ai/schema";
import type { Signal } from "../lib/rules/text";

describe("fallbackFromRules", () => {
    it("trả dangerous khi có tín hiệu dangerous", () => {
        const signals: Signal[] = [
            {
                text: "Yêu cầu cung cấp OTP",
                level: "dangerous",
            },
        ];

        const result = fallbackFromRules(signals);

        expect(result.risk_level).toBe("dangerous");
        expect(result.reasons).toContain(
            "Yêu cầu cung cấp OTP"
        );
        expect(result.evidence_used).toContain(
            "Yêu cầu cung cấp OTP"
        );
        expect(AnalysisSchema.safeParse(result).success).toBe(
            true
        );
    });

    it("trả suspicious khi chỉ có tín hiệu suspicious", () => {
        const signals: Signal[] = [
            {
                text: "Có dấu hiệu tạo áp lực thời gian",
                level: "suspicious",
            },
        ];

        const result = fallbackFromRules(signals);

        expect(result.risk_level).toBe("suspicious");
        expect(result.reasons).toContain(
            "Có dấu hiệu tạo áp lực thời gian"
        );
        expect(AnalysisSchema.safeParse(result).success).toBe(
            true
        );
    });

    it("vẫn trả kết quả hợp lệ khi không có tín hiệu", () => {
        const result = fallbackFromRules([]);

        expect(result.risk_level).toBe("suspicious");
        expect(result.reasons.length).toBeGreaterThan(0);
        expect(result.actions.length).toBeGreaterThan(0);
        expect(result.evidence_used).toEqual([]);
        expect(result.limitations).toContain(
            "chưa có phân tích AI"
        );

        expect(AnalysisSchema.safeParse(result).success).toBe(
            true
        );
    });

    it("giới hạn reasons tối đa 5 và evidence_used tối đa 10", () => {
        const signals: Signal[] = Array.from(
            { length: 12 },
            (_, i) => ({
                text: `Tín hiệu ${i + 1}`,
                level: "suspicious" as const,
            })
        );

        const result = fallbackFromRules(signals);

        expect(result.reasons).toHaveLength(5);
        expect(result.evidence_used).toHaveLength(10);

        expect(result.reasons[0]).toBe("Tín hiệu 1");
        expect(result.reasons[4]).toBe("Tín hiệu 5");
        expect(result.evidence_used[9]).toBe("Tín hiệu 10");

        expect(AnalysisSchema.safeParse(result).success).toBe(
            true
        );
    });

    it("giữ tín hiệu không có level trong evidence nhưng không dùng làm reason", () => {
        const signals: Signal[] = [
            {
                text: "Phát hiện đường link",
            },
        ];

        const result = fallbackFromRules(signals);

        expect(result.evidence_used).toContain(
            "Phát hiện đường link"
        );
        expect(result.reasons).not.toContain(
            "Phát hiện đường link"
        );
        expect(AnalysisSchema.safeParse(result).success).toBe(
            true
        );
    });
});
