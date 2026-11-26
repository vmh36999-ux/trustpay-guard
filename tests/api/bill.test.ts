
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

const mocks = vi.hoisted(() => ({
    rateLimit: vi.fn(),
    clientKey: vi.fn(),
    sniffImageType: vi.fn(),
    runPipeline: vi.fn(),
    pipelineOutput: null as unknown,
}));

vi.mock("@/lib/ratelimit", () => ({
    rateLimit: mocks.rateLimit,
    clientKey: mocks.clientKey,
}));

vi.mock("@/lib/image", () => ({
    sniffImageType: mocks.sniffImageType,
}));

vi.mock("@/lib/pipeline", () => ({
    runPipeline: mocks.runPipeline,
}));

import { POST } from "@/app/api/bill/route";

const VALID_BASE64 = "A".repeat(120);

type BillExtracted = NonNullable<Analysis["extracted"]>;

function makeExtracted(
    overrides: Partial<BillExtracted> = {},
): BillExtracted {
    return {
        amount:
            overrides.amount !== undefined
                ? overrides.amount
                : "500000",

        sender:
            overrides.sender !== undefined
                ? overrides.sender
                : "Nguyen Van A",

        receiver:
            overrides.receiver !== undefined
                ? overrides.receiver
                : "Nguyen Van B",

        bank_name:
            overrides.bank_name !== undefined
                ? overrides.bank_name
                : "Vietcombank",

        account_hint:
            overrides.account_hint !== undefined
                ? overrides.account_hint
                : "****1234",

        txn_time:
            overrides.txn_time !== undefined
                ? overrides.txn_time
                : "01/01/2025 10:00:00",

        txn_id:
            overrides.txn_id !== undefined
                ? overrides.txn_id
                : "TX123456",

        unreadable_fields:
            overrides.unreadable_fields ?? [],

        not_detected_fields:
            overrides.not_detected_fields ?? [],
    };
}

function makeAnalysis(
    overrides: Partial<Analysis> = {},
): Analysis {
    return {
        risk_level: "safe",
        confidence: 0.9,
        scam_type: "none",
        headline: "Chưa phát hiện dấu hiệu bất thường rõ ràng",
        reasons: ["Đây là kết quả kiểm thử."],
        actions: ["Kiểm tra thông tin qua kênh chính thức."],
        evidence_used: [],
        extracted: makeExtracted(),
        share_message: "Hãy xác minh thông tin trước khi giao dịch.",
        limitations: "Kết quả chỉ mang tính tham khảo.",
        ...overrides,
    };
}

function makeRequest(body: string): Request {
    return new Request("http://localhost/api/bill", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body,
    });
}

beforeEach(() => {
    vi.clearAllMocks();

    mocks.clientKey.mockReturnValue("bill:test-ip");
    mocks.rateLimit.mockResolvedValue(true);
    mocks.sniffImageType.mockReturnValue("image/jpeg");

    mocks.pipelineOutput = {
        result: makeAnalysis(),
        aiFailed: false,
    };

    mocks.runPipeline.mockImplementation(
        async (input: {
            finalizeResult?: (
                result: Analysis,
            ) => {
                result: Analysis;
                signals?: Signal[];
            };
        }) => {
            const output = mocks.pipelineOutput as {
                result: Analysis;
                aiFailed: boolean;
            };

            // Mô phỏng bước finalize của pipeline thật.
            const finalized = input.finalizeResult?.(
                output.result,
            );

            return {
                ...output,
                result: finalized?.result ?? output.result,
            };
        },
    );
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("POST /api/bill", () => {
    it("BILL-API-01: trả 400 khi JSON không hợp lệ", async () => {
        const response = await POST(
            makeRequest("{invalid-json"),
        );

        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toBe("Cần tải lên ảnh bill");
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("BILL-API-02: trả 400 khi thiếu imageBase64", async () => {
        const response = await POST(
            makeRequest(JSON.stringify({})),
        );

        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toBe("Cần tải lên ảnh bill");
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("BILL-API-03: trả 400 khi ảnh không đúng định dạng", async () => {
        mocks.sniffImageType.mockReturnValueOnce(null);

        const response = await POST(
            makeRequest(
                JSON.stringify({
                    imageBase64: VALID_BASE64,
                }),
            ),
        );

        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toContain("Ảnh không đúng định dạng");
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("BILL-API-04: trả 429 khi vượt rate limit", async () => {
        mocks.rateLimit.mockResolvedValueOnce(false);

        const response = await POST(
            makeRequest(
                JSON.stringify({
                    imageBase64: VALID_BASE64,
                }),
            ),
        );

        expect(response.status).toBe(429);
        expect(mocks.runPipeline).not.toHaveBeenCalled();
        expect(mocks.sniffImageType).not.toHaveBeenCalled();
    });

    it("BILL-API-05: trả 200 khi bill có dữ liệu đầy đủ", async () => {
        const response = await POST(
            makeRequest(
                JSON.stringify({
                    imageBase64: VALID_BASE64,
                }),
            ),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.aiFailed).toBe(false);
        expect(body.result.risk_level).toBe("safe");

        expect(
            body.result.actions.some(
                (action: string) =>
                    action.includes("số dư") ||
                    action.includes("tiền đã vào"),
            ),
        ).toBe(true);

        expect(mocks.runPipeline).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: "bill",
                image: {
                    base64: VALID_BASE64,
                    mediaType: "image/jpeg",
                },
                finalizeResult: expect.any(Function),
            }),
        );
    });

    it("BILL-API-06: nâng safe lên suspicious khi thiếu mã giao dịch", async () => {
        mocks.pipelineOutput = {
            result: makeAnalysis({
                extracted: makeExtracted({
                    txn_id: null,
                    not_detected_fields: ["txn_id"],
                }),
            }),
            aiFailed: false,
        };

        const response = await POST(
            makeRequest(
                JSON.stringify({
                    imageBase64: VALID_BASE64,
                }),
            ),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.result.risk_level).toBe("suspicious");

        expect(
            body.result.reasons.some(
                (reason: string) =>
                    reason.includes("mã giao dịch"),
            ),
        ).toBe(true);
    });

    it("BILL-API-07: vẫn trả fallback khi OCR hoặc AI thất bại", async () => {
        mocks.pipelineOutput = {
            result: makeAnalysis({
                risk_level: "suspicious",
                headline: "AI tạm thời bận",
                extracted: undefined,
            }),
            aiFailed: true,
        };

        const response = await POST(
            makeRequest(
                JSON.stringify({
                    imageBase64: VALID_BASE64,
                }),
            ),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.aiFailed).toBe(true);
        expect(body.result.risk_level).toBe("suspicious");

        expect(
            body.result.actions.some(
                (action: string) => action.includes("số dư"),
            ),
        ).toBe(true);
    });
});
