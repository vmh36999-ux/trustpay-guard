import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
    rateLimit: vi.fn(),
    clientKey: vi.fn(),
    supabaseAdmin: vi.fn(),
    isSupabaseConfigured: vi.fn(),
    from: vi.fn(),
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
    runPipeline: vi.fn(),
    urlSignals: vi.fn(),
    fetchWebsite: vi.fn(),
    websiteContentSignals: vi.fn(),

    query: {
        select: vi.fn(),
        eq: vi.fn(),
        maybeSingle: vi.fn(),
    },
}));

vi.mock("@/lib/ratelimit", () => ({
    rateLimit: mocks.rateLimit,
    clientKey: mocks.clientKey,
}));

vi.mock("@/lib/supabase/admin", () => ({
    supabaseAdmin: mocks.supabaseAdmin,
    isSupabaseConfigured: mocks.isSupabaseConfigured,
}));

vi.mock("@/lib/pipeline", () => ({
    runPipeline: mocks.runPipeline,
}));

vi.mock("@/lib/rules/url", () => ({
    urlSignals: mocks.urlSignals,
}));

vi.mock("@/lib/url/website-fetcher", () => ({
    fetchWebsite: mocks.fetchWebsite,
}));

vi.mock("@/lib/url/website-signals", () => ({
    websiteContentSignals: mocks.websiteContentSignals,
}));

import { POST } from "@/app/api/lookup/route";

const LAST_REPORTED = "2026-11-26T15:25:31.504822+00:00";

function makeRequest(body: string): Request {
    return new Request("http://localhost/api/lookup", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body,
    });
}

function validBody(
    overrides: Record<string, unknown> = {},
) {
    return {
        type: "account",
        value: "TPG-DEMO-ACCOUNT-001",
        ...overrides,
    };
}

function makeQueryResponse(
    reporters: number | null,
    lastReported: string | null,
) {
    return {
        data:
            reporters === null
                ? null
                : {
                    reporters,
                    last_reported: lastReported,
                },
        error: null,
    };
}

beforeEach(() => {
    vi.clearAllMocks();

    vi.stubEnv(
        "NEXT_PUBLIC_SUPABASE_URL",
        "https://test.supabase.co",
    );
    vi.stubEnv(
        "SUPABASE_SERVICE_ROLE_KEY",
        "test-service-role-key",
    );
    vi.stubEnv("ACCOUNT_HASH_SALT", "test-account-hash-salt");

    mocks.rateLimit.mockResolvedValue(true);
    mocks.clientKey.mockReturnValue("lookup:test-ip");

    mocks.isSupabaseConfigured.mockReturnValue(true);

    mocks.query.select.mockReturnValue(mocks.query);
    mocks.query.eq.mockReturnValue(mocks.query);
    mocks.query.maybeSingle.mockResolvedValue(
        makeQueryResponse(3, LAST_REPORTED),
    );

    mocks.from.mockReturnValue(mocks.query);

    mocks.supabaseAdmin.mockReturnValue({
        from: mocks.from,
    });

    mocks.urlSignals.mockResolvedValue([]);
    mocks.fetchWebsite.mockResolvedValue({
        status: "fetched",
        host: "example-test.invalid",
        finalHost: "example-test.invalid",
        httpStatus: 200,
        contentType: "text/html",
        title: "Trang demo",
        description: null,
        text: "Nội dung trang demo",
        forms: [],
        redirects: 0,
        errorCode: null,
    });
    mocks.websiteContentSignals.mockReturnValue([]);

    mocks.runPipeline.mockResolvedValue({
        result: {
            risk_level: "dangerous",
            headline: "Kết quả kiểm thử Lookup",
        },
        aiFailed: false,
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

describe("POST /api/lookup", () => {
    it("LOOKUP-API-01: trả 429 khi vượt rate limit", async () => {
        mocks.rateLimit.mockResolvedValueOnce(false);

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(429);
        expect(body.error).toContain("quá nhiều");
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-02: trả 400 khi JSON không hợp lệ", async () => {
        const response = await POST(
            makeRequest("{invalid-json"),
        );

        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toBe("Dữ liệu không hợp lệ");
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-03: trả 400 khi dữ liệu đầu vào không hợp lệ", async () => {
        const response = await POST(
            makeRequest(
                JSON.stringify({
                    type: "unknown",
                    value: "TPG-TEST-001",
                }),
            ),
        );

        expect(response.status).toBe(400);
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-04: trả 503 khi Supabase chưa cấu hình", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.isSupabaseConfigured.mockReturnValue(false);

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(503);
        expect(body.error).toContain("chưa khả dụng");
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-05: trả 503 khi thiếu ACCOUNT_HASH_SALT", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        vi.stubEnv("ACCOUNT_HASH_SALT", "");

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-06: trả 503 khi Supabase query trả lỗi", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.query.maybeSingle.mockResolvedValueOnce({
            data: null,
            error: {
                code: "XX000",
                message: "Database error",
            },
        });

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-07: trả 503 khi Supabase query ném exception", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.query.maybeSingle.mockRejectedValueOnce(
            new Error("Unexpected database failure"),
        );

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
        expect(mocks.runPipeline).not.toHaveBeenCalled();
    });

    it("LOOKUP-API-08: trả đúng 3 reporter và lastReported", async () => {
        mocks.query.maybeSingle.mockResolvedValueOnce(
            makeQueryResponse(3, LAST_REPORTED),
        );

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.reporters).toBe(3);
        expect(body.lastReported).toBe(LAST_REPORTED);
        expect(body.aiFailed).toBe(false);

        expect(mocks.from).toHaveBeenCalledWith(
            "v_report_counts",
        );

        expect(mocks.query.select).toHaveBeenCalledWith(
            "reporters,last_reported",
        );

        expect(mocks.query.eq).toHaveBeenNthCalledWith(
            1,
            "target_type",
            "account",
        );

        expect(mocks.query.eq).toHaveBeenNthCalledWith(
            2,
            "target_hash",
            expect.any(String),
        );

        expect(mocks.runPipeline).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: "account",
                text: expect.stringContaining("Số người báo cáo: 3"),
                signals: expect.arrayContaining([
                    expect.objectContaining({
                        level: "dangerous",
                        text: expect.stringContaining("3 người khác nhau"),
                    }),
                ]),
            }),
        );
    });

    it("LOOKUP-API-09: trả 200 và 0 reporter khi không có bản ghi", async () => {
        mocks.query.maybeSingle.mockResolvedValueOnce(
            makeQueryResponse(null, null),
        );

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.reporters).toBe(0);
        expect(body.lastReported).toBeNull();

        expect(mocks.runPipeline).toHaveBeenCalledWith(
            expect.objectContaining({
                signals: expect.arrayContaining([
                    expect.objectContaining({
                        text: expect.stringContaining(
                            "không đồng nghĩa là an toàn",
                        ),
                    }),
                ]),
            }),
        );
    });

    it("LOOKUP-API-10: trả tín hiệu suspicious khi có 2 reporter", async () => {
        mocks.query.maybeSingle.mockResolvedValueOnce(
            makeQueryResponse(2, LAST_REPORTED),
        );

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.reporters).toBe(2);
        expect(body.lastReported).toBe(LAST_REPORTED);

        expect(mocks.runPipeline).toHaveBeenCalledWith(
            expect.objectContaining({
                signals: expect.arrayContaining([
                    expect.objectContaining({
                        level: "suspicious",
                        text: expect.stringContaining("2 báo cáo"),
                    }),
                ]),
            }),
        );
    });

    it("LOOKUP-API-11: bổ sung URL signals khi tra cứu URL", async () => {
        mocks.query.maybeSingle.mockResolvedValueOnce(
            makeQueryResponse(0, null),
        );

        mocks.urlSignals.mockResolvedValueOnce([
            {
                text: "Tên miền giả mạo thương hiệu",
                level: "suspicious",
            },
        ]);

        const response = await POST(
            makeRequest(
                JSON.stringify({
                    type: "url",
                    value: "https://example-test.invalid",
                }),
            ),
        );

        const body = await response.json();

        expect(response.status).toBe(200);

        expect(mocks.urlSignals).toHaveBeenCalledWith(
            "https://example-test.invalid",
        );
        expect(mocks.fetchWebsite).toHaveBeenCalledWith(
            "https://example-test.invalid",
        );
        expect(body.websiteFetch).toMatchObject({
            status: "fetched",
            host: "example-test.invalid",
            title: "Trang demo",
        });

        expect(mocks.runPipeline).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: "url",
                text: expect.stringContaining("Nội dung trang demo"),
                signals: expect.arrayContaining([
                    expect.objectContaining({
                        text: "Tên miền giả mạo thương hiệu",
                        level: "suspicious",
                    }),
                ]),
            }),
        );
    });
});