import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
    getUser: vi.fn(),
    rateLimit: vi.fn(),
    supabaseAdmin: vi.fn(),
    isSupabaseConfigured: vi.fn(),
    from: vi.fn(),
    insert: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
    getUser: mocks.getUser,
}));

vi.mock("@/lib/ratelimit", () => ({
    rateLimit: mocks.rateLimit,
}));

vi.mock("@/lib/supabase/admin", () => ({
    supabaseAdmin: mocks.supabaseAdmin,
    isSupabaseConfigured: mocks.isSupabaseConfigured,
}));

import { POST } from "@/app/api/report/route";

const TEST_USER = {
    id: "test-user-001",
    role: "user" as const,
};

function makeRequest(body: string): Request {
    return new Request("http://localhost/api/report", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body,
    });
}

function validBody() {
    return {
        type: "account",
        value: "TPG-REPORT-TEST-7788",
        scam_type: "other",
        note: "OTP của bạn là 482913",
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

    mocks.isSupabaseConfigured.mockReturnValue(true);

    mocks.getUser.mockResolvedValue(TEST_USER);

    mocks.rateLimit.mockResolvedValue(true);

    mocks.insert.mockResolvedValue({
        error: null,
    });

    mocks.from.mockReturnValue({
        insert: mocks.insert,
    });

    mocks.supabaseAdmin.mockReturnValue({
        from: mocks.from,
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

describe("POST /api/report", () => {
    it("REPORT-API-01: trả 503 khi Supabase chưa cấu hình", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.isSupabaseConfigured.mockReturnValue(false);

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
        expect(mocks.getUser).not.toHaveBeenCalled();
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-02: trả 503 khi thiếu ACCOUNT_HASH_SALT", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        vi.stubEnv("ACCOUNT_HASH_SALT", "");

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
        expect(mocks.getUser).not.toHaveBeenCalled();
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-03: trả 503 khi xác thực phát sinh lỗi", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.getUser.mockRejectedValueOnce(
            new Error("Auth service unavailable"),
        );

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-04: trả 401 khi chưa đăng nhập", async () => {
        mocks.getUser.mockResolvedValueOnce(null);

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(401);
        expect(body.error).toBe("Cần đăng nhập để báo cáo");
        expect(mocks.rateLimit).not.toHaveBeenCalled();
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-05: trả 429 khi vượt rate limit", async () => {
        mocks.rateLimit.mockResolvedValueOnce(false);

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(429);
        expect(body.error).toContain("quá nhiều");
        expect(mocks.rateLimit).toHaveBeenCalledWith(
            `report:${TEST_USER.id}`,
            10,
            3600,
        );
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-06: trả 400 khi JSON không hợp lệ", async () => {
        const response = await POST(
            makeRequest("{invalid-json"),
        );

        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toBe("Dữ liệu không hợp lệ");
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-07: trả 400 khi dữ liệu không qua validation", async () => {
        const response = await POST(
            makeRequest(
                JSON.stringify({
                    type: "invalid",
                    value: "TPG-TEST-001",
                }),
            ),
        );

        expect(response.status).toBe(400);
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-08: trả 400 khi dữ liệu bị loại bỏ hết sau normalize", async () => {
        const response = await POST(
            makeRequest(
                JSON.stringify({
                    type: "account",
                    value: "---",
                }),
            ),
        );

        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toContain("không hợp lệ");
        expect(mocks.insert).not.toHaveBeenCalled();
    });

    it("REPORT-API-09: trả 200 khi gửi báo cáo thành công", async () => {
        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({ ok: true });

        expect(mocks.from).toHaveBeenCalledWith("reports");

        expect(mocks.insert).toHaveBeenCalledWith(
            expect.objectContaining({
                reporter_id: TEST_USER.id,
                target_type: "account",
                target_hint: "****7788",
                scam_type: "other",
            }),
        );

        const insertedData = mocks.insert.mock.calls[0][0];

        expect(insertedData.target_hash).toMatch(/^[a-f0-9]{64}$/);

        // OTP phải được che trước khi lưu.
        expect(insertedData.note).not.toContain("482913");
        expect(insertedData.note).toContain("[MÃ]");
    });

    it("REPORT-API-10: trả 409 khi báo cáo trùng", async () => {
        mocks.insert.mockResolvedValueOnce({
            error: {
                code: "23505",
                message: "duplicate key",
            },
        });

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(409);
        expect(body.error).toBe(
            "Bạn đã báo cáo đối tượng này rồi.",
        );
    });

    it("REPORT-API-11: trả 500 khi Supabase insert thất bại", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.insert.mockResolvedValueOnce({
            error: {
                code: "XX000",
                message: "Database error",
            },
        });

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        const body = await response.json();

        expect(response.status).toBe(500);
        expect(body.error).toBe("Không lưu được báo cáo");
    });

    it("REPORT-API-12: trả 503 khi thao tác Supabase ném exception", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.supabaseAdmin.mockImplementationOnce(() => {
            throw new Error("Unexpected database failure");
        });

        const response = await POST(
            makeRequest(JSON.stringify(validBody())),
        );

        expect(response.status).toBe(503);
    });
});