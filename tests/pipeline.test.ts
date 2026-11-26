import {
    beforeEach,
    afterEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

const mocks = vi.hoisted(() => ({
    analyze: vi.fn(),
    extractTextFromImage: vi.fn(),
    enforceFloor: vi.fn(),
    fallbackFromRules: vi.fn(),
    saveScan: vi.fn(),
}));

vi.mock("@/lib/ai/analyze", () => ({
    analyze: mocks.analyze,
}));

vi.mock("@/lib/ai/ocr", () => ({
    extractTextFromImage: mocks.extractTextFromImage,
}));

vi.mock("@/lib/ai/guardrail", () => ({
    enforceFloor: mocks.enforceFloor,
}));

vi.mock("@/lib/ai/fallback", () => ({
    fallbackFromRules: mocks.fallbackFromRules,
}));

vi.mock("@/lib/scans", () => ({
    saveScan: mocks.saveScan,
}));

import { runPipeline } from "@/lib/pipeline";

function makeAnalysis(
    risk: "safe" | "suspicious" | "dangerous",
): Analysis {
    return {
        risk_level: risk,
        scam_type: "none",
        confidence: 0.9,
        headline: "Kết quả kiểm tra mẫu",
        reasons: ["Đây là kết quả kiểm thử."],
        actions: ["Kiểm tra qua kênh chính thức."],
        evidence_used: [],
        extracted: null,
        share_message: "Hãy kiểm tra nội dung cẩn thận.",
        limitations: "Chưa xác minh nguồn gửi.",
    } as unknown as Analysis;
}

const signals: Signal[] = [
    {
        text: "Tin nhắn có dấu hiệu đáng ngờ",
        level: "suspicious",
    },
];

const aiResult = makeAnalysis("safe");
const fallbackResult = makeAnalysis("suspicious");

beforeEach(() => {
    vi.clearAllMocks();

    mocks.analyze.mockResolvedValue(aiResult);

    mocks.extractTextFromImage.mockResolvedValue(
        "Nội dung OCR kiểm thử.",
    );

    mocks.enforceFloor.mockImplementation(
        (result: Analysis) => result,
    );

    mocks.fallbackFromRules.mockReturnValue(
        fallbackResult,
    );

    mocks.saveScan.mockResolvedValue(undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("runPipeline", () => {
    it("PIPE-01: phân tích text thành công", async () => {
        const result = await runPipeline({
            kind: "text",
            text: "Tin nhắn kiểm thử bình thường.",
            signals,
        });

        expect(mocks.analyze).toHaveBeenCalledTimes(1);

        expect(mocks.analyze).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: "text",
                text: "Tin nhắn kiểm thử bình thường.",
                signals: signals.map((signal) => signal.text),
            }),
        );

        expect(mocks.enforceFloor).toHaveBeenCalledWith(
            aiResult,
            signals,
        );

        expect(result.result).toEqual(aiResult);
        expect(result.aiFailed).toBe(false);
    });

    it("PIPE-02: chuyển sang fallback khi Ollama lỗi", async () => {
        vi.spyOn(console, "error").mockImplementation(
            () => { },
        );

        mocks.analyze.mockRejectedValueOnce(
            new Error("Ollama unavailable"),
        );

        const result = await runPipeline({
            kind: "text",
            text: "Tin nhắn kiểm thử khi AI lỗi.",
            signals,
        });

        expect(mocks.analyze).toHaveBeenCalledTimes(1);

        expect(
            mocks.fallbackFromRules,
        ).toHaveBeenCalledWith(signals);

        expect(result.result).toEqual(fallbackResult);
        expect(result.aiFailed).toBe(true);
    });

    it("PIPE-03: OCR thành công rồi chuyển văn bản sang AI", async () => {
        mocks.extractTextFromImage.mockResolvedValueOnce(
            "Thông báo đơn hàng đã giao.",
        );

        const result = await runPipeline({
            kind: "text",
            image: {
                base64: "/9j/",
                mediaType: "image/jpeg",
            },
            signals,
        });

        expect(
            mocks.extractTextFromImage,
        ).toHaveBeenCalledWith("/9j/");

        expect(mocks.analyze).toHaveBeenCalledTimes(1);

        const analyzeInput = mocks.analyze.mock.calls[0]?.[0];

        expect(analyzeInput.kind).toBe("text");

        expect(analyzeInput.text).toContain(
            "VĂN BẢN TRÍCH XUẤT TỪ ẢNH BẰNG OCR:",
        );

        expect(analyzeInput.text).toContain(
            "Thông báo đơn hàng đã giao.",
        );

        // Qwen nhận văn bản OCR, không nhận ảnh gốc.
        expect(analyzeInput).not.toHaveProperty("image");

        expect(result.aiFailed).toBe(false);
        expect(result.result).toEqual(aiResult);
    });

    it("PIPE-04: chuyển fallback khi OCR thất bại", async () => {
        vi.spyOn(console, "error").mockImplementation(
            () => { },
        );

        mocks.extractTextFromImage.mockRejectedValueOnce(
            new Error("OCR failed"),
        );

        const result = await runPipeline({
            kind: "text",
            image: {
                base64: "/9j/",
                mediaType: "image/jpeg",
            },
            signals,
        });

        expect(
            mocks.extractTextFromImage,
        ).toHaveBeenCalledTimes(1);

        expect(mocks.analyze).not.toHaveBeenCalled();

        expect(
            mocks.fallbackFromRules,
        ).toHaveBeenCalledWith(signals);

        expect(result.result).toEqual(fallbackResult);
        expect(result.aiFailed).toBe(true);
    });

    it("PIPE-05: chuyển fallback khi OCR không nhận diện được chữ", async () => {
        vi.spyOn(console, "error").mockImplementation(
            () => { },
        );

        mocks.extractTextFromImage.mockResolvedValueOnce(
            "   ",
        );

        const result = await runPipeline({
            kind: "text",
            image: {
                base64: "/9j/",
                mediaType: "image/jpeg",
            },
            signals,
        });

        expect(mocks.analyze).not.toHaveBeenCalled();
        expect(mocks.fallbackFromRules).toHaveBeenCalledWith(
            signals,
        );

        expect(result.result).toEqual(fallbackResult);
        expect(result.aiFailed).toBe(true);
    });

    it("PIPE-06: database lỗi không làm hỏng kết quả scan", async () => {
        vi.spyOn(console, "error").mockImplementation(
            () => { },
        );

        mocks.saveScan.mockRejectedValueOnce(
            new Error("Database unavailable"),
        );

        const result = await runPipeline({
            kind: "text",
            text: "Tin nhắn kiểm thử database lỗi.",
            signals,
        });

        expect(mocks.analyze).toHaveBeenCalledTimes(1);
        expect(mocks.saveScan).toHaveBeenCalledTimes(1);

        expect(result.result).toEqual(aiResult);
        expect(result.aiFailed).toBe(false);
    });
    it("PIPE-07: lưu kết quả đã hoàn thiện và tín hiệu bill vào database", async () => {
        const anomaly: Signal = {
            text: "Không trích xuất được mã giao dịch",
            level: "suspicious",
        };

        const finalizedResult: Analysis = {
            ...aiResult,
            risk_level: "suspicious",
            headline: "Bill có thông tin cần xác minh",
            reasons: ["Không trích xuất được mã giao dịch"],
        };

        const result = await runPipeline({
            kind: "bill",
            text: "Nội dung kiểm thử bill",
            signals: [],
            finalizeResult: () => ({
                result: finalizedResult,
                signals: [anomaly],
            }),
        });

        expect(result.result).toEqual(finalizedResult);

        expect(mocks.saveScan).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: "bill",
                result: finalizedResult,
                signals: [
                    "Không trích xuất được mã giao dịch",
                ],
            }),
        );
    });
});
