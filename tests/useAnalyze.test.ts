/**
 * @vitest-environment jsdom
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { useAnalyze } from "@/lib/useAnalyze";

const ENDPOINT = "/api/scan";

function successPayload(headline = "Tin nhắn bình thường") {
  return {
    result: {
      risk_level: "safe",
      headline,
      confidence: 0.9,
      reasons: ["Không phát hiện dấu hiệu đáng ngờ."],
      actions: ["Kiểm tra qua kênh chính thức khi cần."],
    },
    aiFailed: false,
  };
}

function makeResponse(
  body: unknown,
  status = 200,
  retryAfter: string | null = null,
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "retry-after"
          ? retryAfter
          : null,
    },
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

function createAbortableFetch() {
  return vi.fn<typeof fetch>((_input, init) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;

      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }

      signal?.addEventListener(
        "abort",
        () => {
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true },
      );
    });
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useAnalyze", () => {
  it("khởi tạo với trạng thái rỗng", () => {
    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT),
    );

    expect(result.current.loading).toBe(false);
    expect(result.current.errorInfo).toBeNull();
    expect(result.current.data).toBeNull();
  });

  it("nhận kết quả thành công từ API", async () => {
    const payload = successPayload();

    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValue(makeResponse(payload));

    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT),
    );

    const body = { text: "Tin nhắn kiểm tra" };

    await act(async () => {
      await result.current.run(body);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );

    expect(result.current.loading).toBe(false);
    expect(result.current.errorInfo).toBeNull();
    expect(result.current.data?.result.headline).toBe(
      "Tin nhắn bình thường",
    );
  });

  it("xử lý HTTP 429", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValue(
        makeResponse(
          { error: "RATE_LIMIT" },
          429,
          "45",
        ),
      );

    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT),
    );

    await act(async () => {
      await result.current.run({ text: "Test rate limit" });
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.errorInfo).not.toBeNull();
    expect(result.current.errorInfo?.message).toBeTruthy();
  });

  it("từ chối response HTTP 200 không đúng cấu trúc", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValue(
        makeResponse({
          result: {
            risk_level: "unknown",
            headline: "Sai schema",
          },
        }),
      );

    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT),
    );

    await act(async () => {
      await result.current.run({ text: "Test response sai" });
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.errorInfo).not.toBeNull();
  });

  it("xử lý lỗi mạng và retry lại đúng request", async () => {
    const body = { text: "Nội dung cần kiểm tra" };

    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Network error"))
      .mockResolvedValueOnce(
        makeResponse(successPayload("Retry thành công")),
      );

    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT),
    );

    await act(async () => {
      await result.current.run(body);
    });

    expect(result.current.errorInfo).not.toBeNull();
    expect(result.current.data).toBeNull();

    await act(async () => {
      await result.current.retry();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify(body),
    );
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify(body),
    );

    expect(result.current.errorInfo).toBeNull();
    expect(result.current.data?.result.headline).toBe(
      "Retry thành công",
    );
  });

  it("hủy request mà không hiển thị lỗi mạng", async () => {
    const fetchMock = createAbortableFetch();

    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT),
    );

    await act(async () => {
      const pending = result.current.run({
        text: "Nội dung cần hủy",
      });

      await Promise.resolve();

      result.current.cancel();

      await pending;
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.errorInfo).toBeNull();
    expect(result.current.data).toBeNull();

    const signal = fetchMock.mock.calls[0]?.[1]?.signal;

    expect(signal?.aborted).toBe(true);
  });

  it("chuyển sang lỗi timeout khi request quá thời gian", async () => {
    vi.useFakeTimers();

    const fetchMock = createAbortableFetch();

    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAnalyze(ENDPOINT, { timeoutMs: 100 }),
    );

    await act(async () => {
      const pending = result.current.run({
        text: "Nội dung chờ quá lâu",
      });

      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(101);
      await pending;
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.errorInfo).not.toBeNull();
  });
});
