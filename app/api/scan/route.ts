
import { NextResponse } from "next/server";
import { z } from "zod";

import { maskSensitive } from "@/lib/privacy/mask";
import { textSignals, extractUrls } from "@/lib/rules/text";
import { urlSignals } from "@/lib/rules/url";
import {
  rateLimitInfo,
  clientKey,
} from "@/lib/ratelimit";
import { sniffImageType } from "@/lib/image";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 30;

const MAX_TEXT = 4000;
const MAX_IMAGE_B64 = 4_000_000;
const MAX_BODY_BYTES = 4_100_000;

// Chỉ nhận Base64 chuẩn, không nhận data URL hoặc chuỗi tùy ý.
const BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const configuredLimit = Number(
  process.env.SCAN_RATE_LIMIT ?? "12",
);

const RATE_LIMIT =
  Number.isInteger(configuredLimit) && configuredLimit > 0
    ? configuredLimit
    : 12;

const Body = z.object({
  text: z.string().max(MAX_TEXT).optional(),
  imageBase64: z.string().max(MAX_IMAGE_B64).optional(),
});

type ErrorCode =
  | "RATE_LIMIT"
  | "BAD_INPUT"
  | "BAD_IMAGE"
  | "TOO_LARGE"
  | "SERVER";

function fail(
  status: number,
  code: ErrorCode,
  error: string,
  extra: Record<string, unknown> = {},
  headers?: HeadersInit,
) {
  return NextResponse.json(
    {
      error,
      code,
      ...extra,
    },
    {
      status,
      headers,
    },
  );
}

export async function POST(req: Request) {
  const startedAt = performance.now();

  // 1. Rate limit: kiểm tra trước khi xử lý nội dung.
  const limit = await rateLimitInfo(
    clientKey(req, "scan"),
    RATE_LIMIT,
    60,
  );

  if (!limit.ok) {
    return fail(
      429,
      "RATE_LIMIT",
      "Bạn thử quá nhiều lần, vui lòng đợi một chút.",
      {
        retryAfter: limit.retryAfter,
      },
      {
        "Retry-After": String(limit.retryAfter),
      },
    );
  }

  // 2. Kiểm tra kích thước request trước khi parse JSON.
  const contentLength = Number(
    req.headers.get("content-length"),
  );

  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_BODY_BYTES
  ) {
    return fail(
      413,
      "TOO_LARGE",
      "Dữ liệu gửi lên quá lớn. Hãy chọn ảnh nhỏ hơn.",
    );
  }

  // 3. Parse JSON an toàn.
  let json: unknown;

  try {
    json = await req.json();
  } catch {
    return fail(
      400,
      "BAD_INPUT",
      "Dữ liệu gửi lên không hợp lệ.",
    );
  }

  // 4. Validate dữ liệu bằng Zod.
  const parsed = Body.safeParse(json);

  if (!parsed.success) {
    const tooBig = parsed.error.issues.find(
      (issue) => issue.code === "too_big",
    );

    if (tooBig) {
      const field = tooBig.path[0];

      return fail(
        413,
        "TOO_LARGE",
        field === "imageBase64"
          ? "Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn."
          : `Tin nhắn quá dài (tối đa ${MAX_TEXT} ký tự).`,
      );
    }

    return fail(
      400,
      "BAD_INPUT",
      "Dữ liệu gửi lên không đúng định dạng.",
    );
  }

  const text = parsed.data.text?.trim() || undefined;
  const imageBase64 =
    parsed.data.imageBase64?.trim() || undefined;

  // 5. Không nhận request rỗng hoặc chỉ có khoảng trắng.
  if (!text && !imageBase64) {
    return fail(
      400,
      "BAD_INPUT",
      "Hãy dán tin nhắn hoặc chọn ảnh để kiểm tra.",
    );
  }

  // 6. Xác thực ảnh.
  let image:
    | {
      base64: string;
      mediaType: "image/jpeg" | "image/png" | "image/webp";
    }
    | undefined;

  if (imageBase64) {
    if (!BASE64_PATTERN.test(imageBase64)) {
      return fail(
        400,
        "BAD_IMAGE",
        "Dữ liệu ảnh không đúng định dạng Base64.",
      );
    }

    const mediaType = sniffImageType(imageBase64);

    if (!mediaType) {
      return fail(
        400,
        "BAD_IMAGE",
        "Ảnh không đúng định dạng JPEG, PNG hoặc WebP.",
      );
    }

    image = {
      base64: imageBase64,
      mediaType,
    };
  }

  try {
    // 7. Rule Engine: phân tích văn bản.
    const signals = text ? textSignals(text) : [];

    // 8. Tra tối đa 5 URL song song thay vì tuần tự.
    const urls = extractUrls(text ?? "").slice(0, 5);

    const urlResults = await Promise.all(
      urls.map((url) => urlSignals(url)),
    );

    for (const result of urlResults) {
      signals.push(...result);
    }

    const rulesFinishedAt = performance.now();

    // 9. Chạy pipeline hiện tại:
    // OCR -> Qwen3 -> Guardrail -> Fallback nếu AI lỗi.
    const { result, aiFailed } = await runPipeline({
      kind: "text",
      text: text ? maskSensitive(text) : undefined,
      image,
      signals,
    });

    const finishedAt = performance.now();

    const ms = (value: number) => Math.round(value);

    // 10. Trả kết quả và thời gian xử lý.
    return NextResponse.json(
      {
        result,
        aiFailed,
      },
      {
        headers: {
          "Server-Timing": [
            `rules;dur=${ms(rulesFinishedAt - startedAt)}`,
            `ai;dur=${ms(finishedAt - rulesFinishedAt)}`,
            `total;dur=${ms(finishedAt - startedAt)}`,
          ].join(", "),
        },
      },
    );
  } catch (error) {
    console.error(
      "[SCAN_ROUTE_FAILED]",
      error instanceof Error ? error.message : "Unknown error",
    );

    return fail(
      500,
      "SERVER",
      "Hệ thống đang gặp sự cố. Bạn thử lại sau nhé.",
    );
  }
}
