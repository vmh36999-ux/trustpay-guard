import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// Mock các phụ thuộc bên ngoài pipeline.
const mocks = vi.hoisted(() => ({
  rateLimitInfo: vi.fn(),
  clientKey: vi.fn(),
  runPipeline: vi.fn(),
  urlSignals: vi.fn(),
  fetchWebsite: vi.fn(),
  websiteContentSignals: vi.fn(),
}));

vi.mock("@/lib/ratelimit", () => ({
  rateLimitInfo: mocks.rateLimitInfo,
  clientKey: mocks.clientKey,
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

import { POST } from "@/app/api/scan/route";

function makeAnalysis(riskLevel = "safe") {
  return {
    risk_level: riskLevel,
    scam_type: "none",
    confidence: 0.9,
    headline: "Kết quả kiểm tra mẫu",
    reasons: ["Đây là nội dung kiểm thử."],
    actions: ["Kiểm tra qua kênh chính thức khi cần."],
    evidence_used: [],
    extracted: null,
    share_message: "Hãy kiểm tra nội dung cẩn thận.",
    limitations: "Chưa xác minh nguồn gửi.",
  };
}

function makeRequest(
  body: string,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/api/scan", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body,
  });
}

beforeEach(() => {
  vi.clearAllMocks();

  mocks.clientKey.mockReturnValue("scan:test-ip");

  mocks.rateLimitInfo.mockResolvedValue({
    ok: true,
    retryAfter: 0,
  });

  mocks.urlSignals.mockResolvedValue([]);
  mocks.fetchWebsite.mockResolvedValue({
    status: "fetched",
    host: "sample-page.test",
    finalHost: "sample-page.test",
    httpStatus: 200,
    contentType: "text/html",
    title: "Trang kiểm thử",
    description: null,
    text: "Nội dung website kiểm thử",
    forms: [],
    redirects: 0,
    errorCode: null,
  });
  mocks.websiteContentSignals.mockReturnValue([]);

  mocks.runPipeline.mockResolvedValue({
    result: makeAnalysis(),
    aiFailed: false,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/scan", () => {
  it("API-01: trả 400 khi JSON không hợp lệ", async () => {
    const response = await POST(
      makeRequest("{invalid-json"),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.code).toBe("BAD_INPUT");
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-02: trả 400 khi input rỗng", async () => {
    const response = await POST(
      makeRequest(JSON.stringify({})),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.code).toBe("BAD_INPUT");
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-03: trả 400 khi kiểu dữ liệu text không hợp lệ", async () => {
    const response = await POST(
      makeRequest(
        JSON.stringify({ text: 12345 }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.code).toBe("BAD_INPUT");
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-04: trả 413 khi text vượt 4000 ký tự", async () => {
    const response = await POST(
      makeRequest(
        JSON.stringify({
          text: "a".repeat(4001),
        }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(413);
    expect(body.code).toBe("TOO_LARGE");
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-05: trả 413 khi Content-Length vượt giới hạn", async () => {
    const response = await POST(
      makeRequest(
        JSON.stringify({ text: "Xin chào" }),
        { "Content-Length": "4100001" },
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(413);
    expect(body.code).toBe("TOO_LARGE");
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-06: trả 400 BAD_IMAGE khi Base64 không phải ảnh hợp lệ", async () => {
    // Chuỗi Base64 hợp lệ nhưng nội dung không có magic bytes ảnh.
    const response = await POST(
      makeRequest(
        JSON.stringify({
          imageBase64: "ZmFrZQ==",
        }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.code).toBe("BAD_IMAGE");
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-07: trả 429 và Retry-After khi vượt rate limit", async () => {
    mocks.rateLimitInfo.mockResolvedValueOnce({
      ok: false,
      retryAfter: 45,
    });

    const response = await POST(
      makeRequest(
        JSON.stringify({ text: "Xin chào" }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(429);
    expect(body.code).toBe("RATE_LIMIT");
    expect(body.retryAfter).toBe(45);
    expect(response.headers.get("Retry-After")).toBe("45");

    // Rate limit được kiểm tra trước pipeline.
    expect(mocks.runPipeline).not.toHaveBeenCalled();
  });

  it("API-08: trả 200 khi scan text thành công", async () => {
    const result = makeAnalysis("safe");

    mocks.runPipeline.mockResolvedValueOnce({
      result,
      aiFailed: false,
    });

    const response = await POST(
      makeRequest(
        JSON.stringify({
          text: "Xin chào, đây là tin nhắn kiểm thử.",
        }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.aiFailed).toBe(false);
    expect(body.result).toEqual(result);

    expect(mocks.runPipeline).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "text",
        text: "Xin chào, đây là tin nhắn kiểm thử.",
      }),
    );

    const timing = response.headers.get("Server-Timing");

    expect(timing).toContain("rules;dur=");
    expect(timing).toContain("ai;dur=");
    expect(timing).toContain("total;dur=");
  });

  it("API-09: chấp nhận ảnh JPEG có magic bytes hợp lệ", async () => {
    // /9j/ giải mã thành ba byte FF D8 FF của JPEG.
    const response = await POST(
      makeRequest(
        JSON.stringify({
          imageBase64: "/9j/",
        }),
      ),
    );

    expect(response.status).toBe(200);

    expect(mocks.runPipeline).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "text",
        image: {
          base64: "/9j/",
          mediaType: "image/jpeg",
        },
      }),
    );
  });

  it("API-10: trả kết quả fallback khi pipeline báo aiFailed", async () => {
    const fallbackResult = makeAnalysis("suspicious");

    mocks.runPipeline.mockResolvedValueOnce({
      result: fallbackResult,
      aiFailed: true,
    });

    const response = await POST(
      makeRequest(
        JSON.stringify({
          text: "Tin nhắn dùng để kiểm tra fallback.",
        }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.aiFailed).toBe(true);
    expect(body.result.risk_level).toBe("suspicious");
  });

  it("API-11: trả 500 SERVER khi pipeline ném lỗi", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    mocks.runPipeline.mockRejectedValueOnce(
      new Error("Unexpected pipeline failure"),
    );

    const response = await POST(
      makeRequest(
        JSON.stringify({
          text: "Tin nhắn kiểm thử lỗi server.",
        }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.code).toBe("SERVER");
    expect(mocks.runPipeline).toHaveBeenCalledTimes(1);
  });

  it("API-12: tải HTML của URL đầu tiên và gửi nội dung cho AI theo kind=url", async () => {
    mocks.websiteContentSignals.mockReturnValueOnce([
      { text: "Website có form mật khẩu trên domain chưa xác minh", level: "suspicious" },
    ]);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          text: "Vui lòng kiểm tra https://sample-page.test/login",
        }),
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.fetchWebsite).toHaveBeenCalledWith("https://sample-page.test/login");
    expect(body.websiteFetch).toMatchObject({
      status: "fetched",
      host: "sample-page.test",
      title: "Trang kiểm thử",
    });
    expect(mocks.runPipeline).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "url",
        text: expect.stringContaining("Nội dung website kiểm thử"),
        signals: expect.arrayContaining([
          expect.objectContaining({
            text: "Website có form mật khẩu trên domain chưa xác minh",
          }),
        ]),
      }),
    );
  });
});
