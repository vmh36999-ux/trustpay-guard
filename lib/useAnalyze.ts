
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { Analysis } from "@/lib/ai/schema";

import {
  classifyHttp,
  networkError,
  timeoutError,
  type ErrorInfo,
} from "@/lib/errors";

const LEVELS = ["safe", "suspicious", "dangerous"];

const DEFAULT_TIMEOUT_MS = 120_000;

type AnalyzeResponse<T extends object> = {
  result: Analysis;
  aiFailed?: boolean;
} & T;

/**
 * Kiểm tra response từ API trước khi đưa vào giao diện.
 */
function isAnalysisResponse(
  value: unknown,
): value is {
  result: Analysis;
  aiFailed?: boolean;
} {
  if (!value || typeof value !== "object") {
    return false;
  }

  const response = value as {
    result?: Partial<Analysis>;
    aiFailed?: unknown;
  };

  const result = response.result;

  return (
    !!result &&
    LEVELS.includes(result.risk_level as string) &&
    typeof result.headline === "string" &&
    typeof result.confidence === "number" &&
    Array.isArray(result.reasons) &&
    Array.isArray(result.actions) &&
    (
      response.aiFailed === undefined ||
      typeof response.aiFailed === "boolean"
    )
  );
}

export function useAnalyze<T extends object = object>(
  endpoint: string,
  options?: {
    timeoutMs?: number;
  },
) {
  const timeoutMs =
    options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const [loading, setLoading] = useState(false);

  const [errorInfo, setErrorInfo] =
    useState<ErrorInfo | null>(null);

  const [data, setData] =
    useState<AnalyzeResponse<T> | null>(null);

  const controller = useRef<AbortController | null>(null);

  // ID của request mới nhất.
  const sequence = useRef(0);

  // Lưu nội dung để retry.
  const lastBody = useRef<unknown>(null);

  // Phân biệt hủy chủ động với timeout.
  const cancelled = useRef(false);

  const run = useCallback(
    async (body: unknown): Promise<void> => {
      // Hủy request cũ nếu đang chạy.
      controller.current?.abort();

      const currentController = new AbortController();

      controller.current = currentController;

      const requestId = ++sequence.current;

      lastBody.current = body;
      cancelled.current = false;

      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        currentController.abort();
      }, timeoutMs);

      setLoading(true);
      setErrorInfo(null);
      setData(null);

      try {
        const requestOptions: RequestInit = {
          method: "POST",
          signal: currentController.signal,
        };

        if (
          typeof FormData !== "undefined" &&
          body instanceof FormData
        ) {
          // Trình duyệt tự thiết lập multipart boundary.
          // Không tự đặt Content-Type cho FormData.
          requestOptions.body = body;
        } else {
          // Giữ nguyên cách gửi JSON cho những API khác.
          requestOptions.headers = {
            "Content-Type": "application/json",
          };

          requestOptions.body = JSON.stringify(body);
        }

        const response = await fetch(endpoint, requestOptions);

        // Một số lỗi server trả HTML thay vì JSON.
        // Không để res.json() làm hỏng giao diện.
        let json: unknown = null;

        try {
          json = await response.json();
        } catch {
          json = null;
        }

        // Request cũ không được phép ghi đè kết quả mới.
        if (requestId !== sequence.current) {
          return;
        }

        if (!response.ok) {
          setErrorInfo(
            classifyHttp(
              response.status,
              json,
              response.headers.get("Retry-After"),
            ),
          );

          return;
        }

        // HTTP 200 nhưng response không đúng schema.
        if (!isAnalysisResponse(json)) {
          setErrorInfo(
            classifyHttp(502, null),
          );

          return;
        }

        setData(
          json as AnalyzeResponse<T>,
        );
      } catch {
        // Request đã bị thay thế bởi request mới.
        if (requestId !== sequence.current) {
          return;
        }

        // Người dùng tự hủy: không hiển thị lỗi.
        if (cancelled.current) {
          return;
        }

        setErrorInfo(
          timedOut
            ? timeoutError()
            : networkError(),
        );
      } finally {
        clearTimeout(timer);

        // Chỉ request mới nhất được thay đổi loading.
        if (requestId === sequence.current) {
          setLoading(false);

          if (controller.current === currentController) {
            controller.current = null;
          }
        }
      }
    },
    [endpoint, timeoutMs],
  );

  /**
   * Gửi lại chính xác request trước đó.
   */
  const retry = useCallback(() => {
    if (lastBody.current === null) {
      return Promise.resolve();
    }

    return run(lastBody.current);
  }, [run]);

  /**
   * Hủy request hiện tại.
   */
  const cancel = useCallback(() => {
    cancelled.current = true;

    sequence.current++;

    controller.current?.abort();
    controller.current = null;

    setLoading(false);
  }, []);

  /**
   * Xóa toàn bộ trạng thái kết quả và lỗi.
   */
  const reset = useCallback(() => {
    cancel();

    lastBody.current = null;

    setErrorInfo(null);
    setData(null);
  }, [cancel]);

  /**
   * Rời khỏi trang thì hủy request đang chạy.
   */
  useEffect(() => {
    return () => {
      sequence.current++;

      cancelled.current = true;

      controller.current?.abort();
      controller.current = null;
    };
  }, []);

  return {
    loading,

    // Tương thích ngược với các trang đang sử dụng error dạng string.
    error: errorInfo?.message ?? null,

    errorInfo,
    data,

    run,
    retry,
    cancel,
    reset,
  };
}
