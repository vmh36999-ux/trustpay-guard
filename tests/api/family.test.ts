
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
    from: vi.fn(),

    select: vi.fn(),
    selectEq: vi.fn(),
    selectMaybeSingle: vi.fn(),

    update: vi.fn(),
    updateEq: vi.fn(),
    updateGt: vi.fn(),
    updateSelect: vi.fn(),
    updateMaybeSingle: vi.fn(),
}));

vi.mock("@/lib/ratelimit", () => ({
    rateLimit: mocks.rateLimit,
    clientKey: mocks.clientKey,
}));

vi.mock("@/lib/supabase/admin", () => ({
    supabaseAdmin: mocks.supabaseAdmin,
}));

import {
    GET,
    POST,
} from "@/app/api/family/[token]/route";

const VALID_TOKEN = "family-token-1234567890123456";

const URL = `/api/family/${VALID_TOKEN}`;

const selectChain = {
    eq: mocks.selectEq,
    maybeSingle: mocks.selectMaybeSingle,
};

const updateChain = {
    eq: mocks.updateEq,
    gt: mocks.updateGt,
    select: mocks.updateSelect,
    maybeSingle: mocks.updateMaybeSingle,
};

function makeRow(
    overrides: Record<string, unknown> = {},
) {
    return {
        summary: "Kiểm tra giao dịch chuyển tiền",
        risk_level: "suspicious",
        reasons: ["Người lạ yêu cầu chuyển tiền trước."],
        status: "pending",
        responder_note: null,
        expires_at: new Date(
            Date.now() + 60 * 60 * 1000,
        ).toISOString(),
        ...overrides,
    };
}

function makeRequest(
    path: string,
    method: "GET" | "POST" = "GET",
    body?: string,
): Request {
    return new Request(`http://localhost${path}`, {
        method,
        ...(body !== undefined
            ? {
                headers: {
                    "Content-Type": "application/json",
                },
                body,
            }
            : {}),
    });
}

function makeContext(token = VALID_TOKEN) {
    return {
        params: { token },
    };
}

function makeReply(
    decision: string,
    note?: string,
) {
    return JSON.stringify({
        decision,
        ...(note !== undefined ? { note } : {}),
        ...(decision === "confirmed_safe"
            ? {
                verification_method: "official_phone",
                verification_checks: {
                    checked_official_source: true,
                    confirmed_request: true,
                    matched_details: true,
                },
            }
            : {}),
    });
}

beforeEach(() => {
    vi.resetAllMocks();

    mocks.clientKey.mockReturnValue("family:test-ip");
    mocks.rateLimit.mockResolvedValue(true);

    mocks.select.mockReturnValue(selectChain);
    mocks.selectEq.mockReturnValue(selectChain);

    mocks.update.mockReturnValue(updateChain);
    mocks.updateEq.mockReturnValue(updateChain);
    mocks.updateGt.mockReturnValue(updateChain);
    mocks.updateSelect.mockReturnValue(updateChain);

    mocks.selectMaybeSingle.mockResolvedValue({
        data: makeRow(),
        error: null,
    });

    mocks.updateMaybeSingle.mockResolvedValue({
        data: { token: VALID_TOKEN },
        error: null,
    });

    mocks.from.mockReturnValue({
        select: mocks.select,
        update: mocks.update,
    });

    mocks.supabaseAdmin.mockReturnValue({
        from: mocks.from,
    });
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("GET /api/family/[token]", () => {
    it("FAMILY-GET-01: trả 429 khi vượt rate limit", async () => {
        mocks.rateLimit.mockResolvedValueOnce(false);

        const response = await GET(
            makeRequest(URL),
            makeContext(),
        );

        expect(response.status).toBe(429);
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
    });

    it("FAMILY-GET-02: trả 404 khi token sai định dạng", async () => {
        const response = await GET(
            makeRequest("/api/family/invalid"),
            makeContext("invalid"),
        );

        expect(response.status).toBe(404);
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
    });

    it("FAMILY-GET-03: trả 404 khi token không tồn tại", async () => {
        mocks.selectMaybeSingle.mockResolvedValueOnce({
            data: null,
            error: null,
        });

        const response = await GET(
            makeRequest(URL),
            makeContext(),
        );

        expect(response.status).toBe(404);
    });

    it("FAMILY-GET-04: trả 410 khi token hết hạn", async () => {
        mocks.selectMaybeSingle.mockResolvedValueOnce({
            data: makeRow({
                expires_at: "2020-01-01T00:00:00.000Z",
            }),
            error: null,
        });

        const response = await GET(
            makeRequest(URL),
            makeContext(),
        );

        expect(response.status).toBe(410);
    });

    it("FAMILY-GET-05: trả 200 khi token hợp lệ", async () => {
        const response = await GET(
            makeRequest(URL),
            makeContext(),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.summary).toBe(
            "Kiểm tra giao dịch chuyển tiền",
        );
        expect(body.status).toBe("pending");

        expect(mocks.from).toHaveBeenCalledWith(
            "family_requests",
        );
    });

    it("FAMILY-GET-06: trả 500 khi database query thất bại", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.selectMaybeSingle.mockResolvedValueOnce({
            data: null,
            error: {
                code: "XX000",
                message: "Database failure",
            },
        });

        const response = await GET(
            makeRequest(URL),
            makeContext(),
        );

        expect(response.status).toBe(500);
    });
});

describe("POST /api/family/[token]", () => {
    it("FAMILY-POST-01: trả 429 khi vượt rate limit", async () => {
        mocks.rateLimit.mockResolvedValueOnce(false);

        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("stop"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(429);
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-02: trả 404 khi token sai định dạng", async () => {
        const response = await POST(
            makeRequest(
                "/api/family/invalid",
                "POST",
                makeReply("stop"),
            ),
            makeContext("invalid"),
        );

        expect(response.status).toBe(404);
        expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-03: trả 400 khi JSON không hợp lệ", async () => {
        const response = await POST(
            makeRequest(URL, "POST", "{invalid-json"),
            makeContext(),
        );

        expect(response.status).toBe(400);
        expect(mocks.update).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-04: trả 400 khi decision không hợp lệ", async () => {
        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("unknown"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(400);
        expect(mocks.update).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-05: trả 404 khi token không tồn tại", async () => {
        mocks.selectMaybeSingle.mockResolvedValueOnce({
            data: null,
            error: null,
        });

        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("stop"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(404);
        expect(mocks.update).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-06: trả 410 khi token hết hạn", async () => {
        mocks.selectMaybeSingle.mockResolvedValueOnce({
            data: makeRow({
                expires_at: "2020-01-01T00:00:00.000Z",
            }),
            error: null,
        });

        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("stop"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(410);
        expect(mocks.update).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-07: trả 409 khi yêu cầu đã được phản hồi", async () => {
        mocks.selectMaybeSingle.mockResolvedValueOnce({
            data: makeRow({
                status: "stop",
            }),
            error: null,
        });

        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("confirmed_safe"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(409);
        expect(mocks.update).not.toHaveBeenCalled();
    });

    it("FAMILY-POST-08: trả 200 khi người thân chọn Dừng lại", async () => {
        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply(
                    "stop",
                    "Không nên chuyển tiền.",
                ),
            ),
            makeContext(),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({ ok: true });

        expect(mocks.update).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "stop",
                responder_note: "Không nên chuyển tiền.",
                responded_at: expect.any(String),
            }),
        );

        expect(mocks.updateEq).toHaveBeenCalledWith(
            "token",
            VALID_TOKEN,
        );

        expect(mocks.updateSelect).toHaveBeenCalledWith(
            "token",
        );
    });

    it("FAMILY-POST-09: trả 200 khi người thân xác nhận an toàn", async () => {
        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("confirmed_safe"),
            ),
            makeContext(),
        );

        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.ok).toBe(true);

        expect(mocks.update).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "confirmed_safe",
                responder_note: null,
            }),
        );
    });

    it("FAMILY-POST-10: trả 409 khi update không còn bản ghi pending", async () => {
        mocks.selectMaybeSingle
            .mockResolvedValueOnce({
                data: makeRow(),
                error: null,
            })
            .mockResolvedValueOnce({
                data: makeRow({
                    status: "stop",
                }),
                error: null,
            });

        mocks.updateMaybeSingle.mockResolvedValueOnce({
            data: null,
            error: null,
        });

        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("confirmed_safe"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(409);
    });

    it("FAMILY-POST-11: chỉ một request thành công khi có hai phản hồi đồng thời", async () => {
        mocks.selectMaybeSingle
            .mockResolvedValueOnce({
                data: makeRow(),
                error: null,
            })
            .mockResolvedValueOnce({
                data: makeRow(),
                error: null,
            })
            .mockResolvedValueOnce({
                data: makeRow({
                    status: "stop",
                }),
                error: null,
            });

        mocks.updateMaybeSingle
            .mockResolvedValueOnce({
                data: { token: VALID_TOKEN },
                error: null,
            })
            .mockResolvedValueOnce({
                data: null,
                error: null,
            });

        const [responseA, responseB] = await Promise.all([
            POST(
                makeRequest(
                    URL,
                    "POST",
                    makeReply("stop"),
                ),
                makeContext(),
            ),
            POST(
                makeRequest(
                    URL,
                    "POST",
                    makeReply("confirmed_safe"),
                ),
                makeContext(),
            ),
        ]);

        const statuses = [
            responseA.status,
            responseB.status,
        ].sort((a, b) => a - b);

        expect(statuses).toEqual([200, 409]);
        expect(mocks.updateMaybeSingle).toHaveBeenCalledTimes(2);
    });

    it("FAMILY-POST-12: trả 500 khi Supabase update thất bại", async () => {
        vi.spyOn(console, "error").mockImplementation(() => { });

        mocks.updateMaybeSingle.mockResolvedValueOnce({
            data: null,
            error: {
                code: "XX000",
                message: "Database update failed",
            },
        });

        const response = await POST(
            makeRequest(
                URL,
                "POST",
                makeReply("stop"),
            ),
            makeContext(),
        );

        expect(response.status).toBe(500);
    });
});
