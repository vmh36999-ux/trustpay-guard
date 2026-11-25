
import { describe, expect, it } from "vitest";
import { enforceFloor } from "../lib/ai/guardrail";
import type { Analysis } from "../lib/ai/schema";
import type { Signal } from "../lib/rules/text";

// UPDATED: Đồng bộ chính xác với lib/ai/guardrail.ts.
const HARD_DANGER_EVIDENCE =
    "Hệ thống nâng mức cảnh báo dựa trên tín hiệu nguy hiểm từ quy tắc.";

function createAnalysis(
    overrides: Partial<Analysis> = {}
): Analysis {
    return {
        risk_level: "safe",
        confidence: 0.8,
        scam_type: "other",
        headline: "Kết quả phân tích",
        reasons: ["Chưa phát hiện dấu hiệu rõ ràng"],
        actions: ["Kiểm tra thông tin qua kênh chính thức"],
        evidence_used: ["Không có tín hiệu nguy hiểm rõ ràng"],
        share_message: "Hãy kiểm tra thông tin trước khi giao dịch.",
        limitations: "Kết quả chỉ mang tính tham khảo.",
        ...overrides,
    };
}

describe("enforceFloor", () => {
    it.each(["safe", "suspicious"] as const)(
        "nâng mức %s lên dangerous khi có tín hiệu dangerous",
        (riskLevel) => {
            const analysis = createAnalysis({
                risk_level: riskLevel,
            });

            const signals: Signal[] = [
                {
                    text: "Yêu cầu người dùng cung cấp OTP",
                    level: "dangerous",
                },
            ];

            const result = enforceFloor(analysis, signals);

            expect(result.risk_level).toBe("dangerous");
            expect(result.evidence_used).toContain(
                HARD_DANGER_EVIDENCE
            );
        }
    );

    it("giữ nguyên dangerous nếu AI đã đánh giá dangerous", () => {
        const analysis = createAnalysis({
            risk_level: "dangerous",
        });

        const result = enforceFloor(analysis, [
            {
                text: "Yêu cầu cung cấp OTP",
                level: "dangerous",
            },
        ]);

        expect(result.risk_level).toBe("dangerous");
        expect(result.evidence_used).not.toContain(
            HARD_DANGER_EVIDENCE
        );
    });

    it("không nâng mức khi chỉ có tín hiệu suspicious", () => {
        const analysis = createAnalysis({
            risk_level: "safe",
        });

        const result = enforceFloor(analysis, [
            {
                text: "Có dấu hiệu tạo áp lực thời gian",
                level: "suspicious",
            },
        ]);

        expect(result.risk_level).toBe("safe");
        expect(result).toBe(analysis);
    });

    it("không để evidence_used vượt quá 10 phần tử", () => {
        const evidence = Array.from(
            { length: 10 },
            (_, i) => `Bằng chứng ${i + 1}`
        );

        const analysis = createAnalysis({
            risk_level: "safe",
            evidence_used: evidence,
        });

        const result = enforceFloor(analysis, [
            {
                text: "Yêu cầu OTP",
                level: "dangerous",
            },
        ]);

        expect(result.evidence_used).toHaveLength(10);
        expect(result.evidence_used.slice(0, 9)).toEqual(
            evidence.slice(0, 9)
        );
        expect(result.evidence_used[9]).toBe(
            HARD_DANGER_EVIDENCE
        );
    });

    it("không thêm bằng chứng guardrail trùng lặp", () => {
        const analysis = createAnalysis({
            risk_level: "safe",
            evidence_used: [
                "Bằng chứng khác",
                HARD_DANGER_EVIDENCE,
            ],
        });

        const result = enforceFloor(analysis, [
            {
                text: "Yêu cầu cung cấp OTP",
                level: "dangerous",
            },
        ]);

        const count = result.evidence_used.filter(
            (item) => item === HARD_DANGER_EVIDENCE
        ).length;

        expect(result.risk_level).toBe("dangerous");
        expect(count).toBe(1);
    });

    it("không sửa object ban đầu khi nâng mức rủi ro", () => {
        const analysis = createAnalysis({
            risk_level: "safe",
            evidence_used: ["Bằng chứng ban đầu"],
        });

        const result = enforceFloor(analysis, [
            {
                text: "Yêu cầu cung cấp OTP",
                level: "dangerous",
            },
        ]);

        expect(result).not.toBe(analysis);
        expect(analysis.risk_level).toBe("safe");
        expect(analysis.evidence_used).toEqual([
            "Bằng chứng ban đầu",
        ]);

        expect(result.risk_level).toBe("dangerous");
    });

    // UPDATED: Kiểm tra Guardrail đồng bộ kết quả khi có tín hiệu lừa đảo trúng thưởng.
    it("đồng bộ loại lừa đảo và nội dung cảnh báo khi Rule Engine phát hiện yêu cầu chuyển tiền để nhận thưởng", () => {
        const analysis = createAnalysis({
            risk_level: "safe",
            scam_type: "none",
            confidence: 0.95,
            headline: "Giao dịch thanh toán bình thường",
        });

        const signals: Signal[] = [
            {
                text: "Yêu cầu chuyển tiền hoặc đóng phí để nhận thưởng/quà",
                level: "dangerous",
                scamType: "lottery_prize",
            },
        ];

        const result = enforceFloor(analysis, signals);

        expect(result.risk_level).toBe("dangerous");
        expect(result.scam_type).toBe("lottery_prize");
        expect(result.headline).toContain("chuyển tiền");
        expect(result.reasons).toContain(signals[0].text);
        expect(result.actions[0]).toContain("Không chuyển tiền");
        expect(result.confidence).toBeLessThanOrEqual(0.7);
        expect(result.evidence_used).toContain(
            HARD_DANGER_EVIDENCE
        );
    });
});
