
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

import {
    MAX_BILL_MULTIPART_REQUEST_BYTES,
    MAX_BILL_JSON_REQUEST_BYTES,
} from "@/lib/imageLimits";

const mocks = vi.hoisted(() => ({
    rateLimit: vi.fn(),
    clientKey: vi.fn(),
    sniffImageType: vi.fn(),
    sniffImageBytes: vi.fn(),
    runPipeline: vi.fn(),
    pipelineOutput: null as unknown,
}));

vi.mock("@/lib/ratelimit", () => ({
    rateLimit: mocks.rateLimit,
    clientKey: mocks.clientKey,
}));

vi.mock("@/lib/image", () => ({
    sniffImageType: mocks.sniffImageType,
    sniffImageBytes: mocks.sniffImageBytes,
}));

vi.mock("@/lib/pipeline", () => ({
    runPipeline: mocks.runPipeline,
}));

// Mock ELA để API test không phải nạp sharp
// hoặc thực thi module server-only.
vi.mock("@/lib/rules/image-ela", () => ({
    analyzeJpegEla: vi.fn().mockResolvedValue({
        status: "measured",
        message: "ELA mock result for API test.",
        metrics: null,
    }),
}));

import { POST } from "@/app/api/bill/route";

const VALID_BASE64 = "A".repeat(120);

type BillExtracted = NonNullable<Analysis["extracted"]>;

type OriginalImage = {
    bytes: Uint8Array;
    mediaType: "image/jpeg" | "image/png" | "image/webp";
};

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

/**
 * Tạo multipart request có ảnh gốc.
 */
function makeMultipartRequest(
    originalBytes: Uint8Array,
): Request {
    const formData = new FormData();

    formData.set("imageBase64", VALID_BASE64);

    const blob = new Blob(
        [Buffer.from(originalBytes)],
        { type: "image/jpeg" },
    );

    formData.set(
        "originalImage",
        blob,
        "original-image",
    );

    return new Request("http://localhost/api/bill", {
        method: "POST",
        body: formData,
    });
}

/**
 * JPEG tối thiểu có:
 * SOI + SOF0 + SOS + scan data + EOI.
 *
 * Dùng để test parser mà không cần ảnh thật.
 */
function makeMinimalJpeg(): Uint8Array {
    return new Uint8Array([
        // SOI
        0xff, 0xd8,

        // SOF0: 1x1 pixel, 1 component
        0xff, 0xc0, 0x00, 0x0b,
        0x08, 0x00, 0x01,
        0x00, 0x01,
        0x01, 0x01, 0x11, 0x00,

        // SOS
        0xff, 0xda, 0x00, 0x08,
        0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,

        // Scan data + EOI
        0x11, 0xff, 0xd9,
    ]);
}

beforeEach(() => {
    vi.clearAllMocks();

    mocks.clientKey.mockReturnValue("bill:test-ip");
    mocks.rateLimit.mockResolvedValue(true);

    mocks.sniffImageType.mockReturnValue("image/jpeg");
    mocks.sniffImageBytes.mockReturnValue("image/jpeg");

    mocks.pipelineOutput = {
        result: makeAnalysis(),
        aiFailed: false,
    };

    mocks.runPipeline.mockImplementation(
        async (input: {
            originalImage?: OriginalImage;

            finalizeResult?: (
                result: Analysis,
                context: {
                    ocrText?: string;
                    originalImage?: OriginalImage;
                },
            ) =>
                | {
                    result: Analysis;
                    signals?: Signal[];
                }
                | Promise<{
                    result: Analysis;
                    signals?: Signal[];
                }>;
        }) => {
            const output = mocks.pipelineOutput as {
                result: Analysis;
                aiFailed: boolean;
            };

            // Mô phỏng pipeline thật:
            // truyền OCR và ảnh gốc vào finalizer.
            const finalized = await input.finalizeResult?.(
                output.result,
                {
                    ocrText: undefined,
                    originalImage: input.originalImage,
                },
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
    // ==========================================
    // JSON API CŨ
    // ==========================================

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

        expect(body.forensics.status).toBe("unavailable");
        expect(body.forensics.report).toBeNull();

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

        expect(body.forensics.status).toBe("unavailable");

        expect(
            body.result.actions.some(
                (action: string) => action.includes("số dư"),
            ),
        ).toBe(true);
    });

    // ==========================================
    // ORIGINAL IMAGE + FORENSICS
    // ==========================================

    it("BILL-API-08: phân tích ảnh gốc hợp lệ và chuyển vào pipeline", async () => {
        const originalBytes = makeMinimalJpeg();

        const response = await POST(
            makeMultipartRequest(originalBytes),
        );

        expect(response.status).toBe(200);

        const body = await response.json();

        expect(body.forensics.status).toBe("analyzed");
        expect(body.forensics.report.format).toBe("image/jpeg");
        expect(body.forensics.report.structureValid).toBe(true);
        expect(body.forensics.report.validationScope).toBe(
            "container-only",
        );

        expect(mocks.sniffImageBytes).toHaveBeenCalled();

        const pipelineInput = mocks.runPipeline.mock.calls[0]?.[0] as {
            originalImage?: OriginalImage;
        };

        expect(pipelineInput.originalImage).toBeDefined();
        expect(pipelineInput.originalImage?.mediaType).toBe("image/jpeg");

        expect(
            Array.from(pipelineInput.originalImage!.bytes),
        ).toEqual(Array.from(originalBytes));

        // Forensics không được tự nâng risk_level.
        expect(body.result.risk_level).toBe("safe");
    });

    it("BILL-API-09: bỏ qua ảnh gốc sai magic bytes nhưng vẫn chạy OCR", async () => {
        const invalidBytes = new Uint8Array([
            0x00, 0x01, 0x02, 0x03,
            0x04, 0x05, 0x06, 0x07,
            0x08, 0x09, 0x0a, 0x0b,
        ]);

        mocks.sniffImageBytes.mockReturnValueOnce(null);

        const response = await POST(
            makeMultipartRequest(invalidBytes),
        );

        expect(response.status).toBe(200);

        const body = await response.json();

        expect(body.forensics.status).toBe("unavailable");
        expect(body.forensics.report).toBeNull();

        expect(mocks.sniffImageBytes).toHaveBeenCalledTimes(1);

        const pipelineInput = mocks.runPipeline.mock.calls[0]?.[0] as {
            image?: unknown;
            originalImage?: unknown;
        };

        expect(pipelineInput.image).toBeDefined();
        expect(pipelineInput.originalImage).toBeUndefined();
    });

    it("BILL-API-10: bỏ qua ảnh gốc vượt 2 MB nhưng vẫn chạy OCR", async () => {
        const oversizedBytes = new Uint8Array(
            2 * 1024 * 1024 + 1,
        );

        oversizedBytes.set([
            0xff, 0xd8, 0xff,
            0xe0, 0x00, 0x10,
            0x4a, 0x46, 0x49, 0x46,
            0x00, 0x01,
        ]);

        const response = await POST(
            makeMultipartRequest(oversizedBytes),
        );

        expect(response.status).toBe(200);

        const body = await response.json();

        expect(body.forensics.status).toBe("unavailable");
        expect(body.forensics.report).toBeNull();

        expect(mocks.sniffImageBytes).not.toHaveBeenCalled();

        const pipelineInput = mocks.runPipeline.mock.calls[0]?.[0] as {
            image?: unknown;
            originalImage?: unknown;
        };

        expect(pipelineInput.image).toBeDefined();
        expect(pipelineInput.originalImage).toBeUndefined();
    });

    // ==========================================
    // HTTP REQUEST SIZE LIMIT
    // ==========================================

    it("BILL-API-11: trả 413 khi multipart request vượt 4 MiB", async () => {
        const oversizedBody = "x".repeat(
            MAX_BILL_MULTIPART_REQUEST_BYTES + 1,
        );

        const request = new Request(
            "http://localhost/api/bill",
            {
                method: "POST",
                headers: {
                    "Content-Type": "multipart/form-data; boundary=test",
                },
                body: oversizedBody,
            },
        );

        const response = await POST(request);
        const body = await response.json();

        expect(response.status).toBe(413);
        expect(body.error).toContain("vượt giới hạn");

        expect(mocks.sniffImageType).not.toHaveBeenCalled();
        expect(mocks.sniffImageBytes).not.toHaveBeenCalled();
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("BILL-API-12: trả 413 khi JSON request vượt giới hạn", async () => {
        const oversizedBody = " ".repeat(
            MAX_BILL_JSON_REQUEST_BYTES + 1,
        );

        const request = new Request(
            "http://localhost/api/bill",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: oversizedBody,
            },
        );

        const response = await POST(request);

        expect(response.status).toBe(413);
        expect(mocks.sniffImageType).not.toHaveBeenCalled();
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });
});
