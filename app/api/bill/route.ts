
import { NextResponse } from "next/server";
import { z } from "zod";

import { rateLimit, clientKey } from "@/lib/ratelimit";

import {
  sniffImageBytes,
  sniffImageType,
} from "@/lib/image";

import {
  MAX_FORENSIC_IMAGE_BYTES,
  MAX_BILL_MULTIPART_REQUEST_BYTES,
  MAX_BILL_JSON_REQUEST_BYTES,
} from "@/lib/imageLimits";

import {
  readRequestBodyLimited,
  RequestBodyTooLargeError,
} from "@/lib/requestBody";

import { runPipeline } from "@/lib/pipeline";
import { BILL_HINT } from "@/lib/ai/prompts";

import {
  applyBillSignals,
  billSignals,
} from "@/lib/rules/bill";

import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

import {
  reconcileBillExtraction,
} from "@/lib/rules/bill-reconcile";

import {
  BILL_VERIFICATION_UNVERIFIED,
} from "@/lib/bill/verification";

import {
  inspectImageForensics,
} from "@/lib/rules/image-forensics";

import type {
  BillForensicsResponse,
} from "@/lib/bill/forensics";

import { analyzeJpegEla } from "@/lib/rules/image-ela";


export const maxDuration = 60;

const Body = z.object({
  imageBase64: z.string().min(100).max(7_000_000),
});

const CHECK_BALANCE =
  "Mở app ngân hàng chính thức kiểm tra số dư và lịch sử giao dịch trước khi giao hàng.";

/**
 * Luôn nhắc người nhận kiểm tra giao dịch
 * trên ứng dụng ngân hàng chính thức.
 */
function ensureBalanceReminder(
  analysis: Analysis,
): Analysis {
  const hasReminder = analysis.actions.some(
    (action) =>
      action.includes("số dư") ||
      action.includes("tiền đã vào"),
  );

  if (hasReminder) {
    return analysis;
  }

  return {
    ...analysis,
    actions: [
      CHECK_BALANCE,
      ...analysis.actions,
    ].slice(0, 5),
  };
}

/**
 * Kiểm tra một FormData entry có phải File hay không.
 */
function isFileEntry(
  value: FormDataEntryValue | null,
): value is File {
  return (
    value !== null &&
    typeof value !== "string" &&
    typeof value.arrayBuffer === "function" &&
    typeof value.size === "number"
  );
}

/**
 * POST /api/bill
 *
 * Hỗ trợ:
 * - application/json: tương thích client cũ.
 * - multipart/form-data: ảnh JPEG nén + ảnh gốc.
 *
 * Giới hạn request được áp dụng trước khi parse body.
 */
export async function POST(req: Request) {
  // ==========================================
  // 1. RATE LIMIT
  // ==========================================

  if (!(await rateLimit(clientKey(req, "bill")))) {
    return NextResponse.json(
      {
        error: "Bạn thử quá nhiều lần, vui lòng đợi một chút.",
      },
      { status: 429 },
    );
  }

  // ==========================================
  // 2. XÁC ĐỊNH CONTENT TYPE VÀ GIỚI HẠN REQUEST
  // ==========================================

  const contentType =
    req.headers.get("content-type") ?? "";

  const isMultipart = contentType
    .toLowerCase()
    .includes("multipart/form-data");

  const maxRequestBytes = isMultipart
    ? MAX_BILL_MULTIPART_REQUEST_BYTES
    : MAX_BILL_JSON_REQUEST_BYTES;

  let requestBytes: Uint8Array;

  try {
    requestBytes = await readRequestBodyLimited(
      req,
      maxRequestBytes,
    );
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        {
          error: isMultipart
            ? "Dữ liệu tải lên vượt giới hạn 4 MiB. Hãy chọn ảnh gốc nhỏ hơn 2 MB."
            : "Nội dung gửi lên vượt giới hạn dung lượng cho phép.",
        },
        { status: 413 },
      );
    }

    return NextResponse.json(
      {
        error: "Không thể đọc dữ liệu tải lên.",
      },
      { status: 400 },
    );
  }

  // ==========================================
  // 3. PARSE REQUEST
  // ==========================================

  let rawBody: unknown = null;
  let originalFile: File | null = null;

  if (isMultipart) {
    const multipartBuffer = new ArrayBuffer(
      requestBytes.byteLength,
    );

    new Uint8Array(multipartBuffer).set(requestBytes);

    const parsedFormData = await new Response(
      multipartBuffer,
      {
        headers: {
          "Content-Type": contentType,
        },
      },
    )
      .formData()
      .catch(() => null);

    if (parsedFormData) {
      rawBody = {
        imageBase64: parsedFormData.get("imageBase64"),
      };

      const candidate =
        parsedFormData.get("originalImage");

      if (isFileEntry(candidate)) {
        originalFile = candidate;
      }
    }
  } else {
    try {
      rawBody = JSON.parse(
        new TextDecoder().decode(requestBytes),
      );
    } catch {
      rawBody = null;
    }
  }

  // ==========================================
  // 4. VALIDATE BODY
  // ==========================================

  const parsed = Body.safeParse(rawBody);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Cần tải lên ảnh bill",
      },
      { status: 400 },
    );
  }

  // ==========================================
  // 5. VALIDATE ẢNH DÀNH CHO OCR
  // ==========================================

  const mediaType = sniffImageType(
    parsed.data.imageBase64,
  );

  if (!mediaType) {
    return NextResponse.json(
      {
        error: "Ảnh không đúng định dạng (JPEG/PNG/WebP)",
      },
      { status: 400 },
    );
  }

  // ==========================================
  // 6. CHUẨN BỊ ẢNH GỐC CHO IMAGE FORENSICS
  // ==========================================

  let originalImage:
    | {
      bytes: Uint8Array;
      mediaType: "image/jpeg" | "image/png" | "image/webp";
    }
    | undefined;

  if (
    originalFile &&
    originalFile.size > 0 &&
    originalFile.size <= MAX_FORENSIC_IMAGE_BYTES
  ) {
    try {
      const bytes = new Uint8Array(
        await originalFile.arrayBuffer(),
      );

      const originalMediaType =
        sniffImageBytes(bytes);

      if (
        bytes.byteLength === originalFile.size &&
        originalMediaType
      ) {
        originalImage = {
          bytes,
          mediaType: originalMediaType,
        };
      }
    } catch {
      originalImage = undefined;
    }
  }

  // ==========================================
  // 7. RUN PIPELINE
  // ==========================================

  const initialSignals: Signal[] = [];

  let forensics: BillForensicsResponse = {
    status: "unavailable",
    report: null,
    ela: {
      status: "unavailable",
      message: "Không có ảnh gốc để phân tích ELA.",
      metrics: null,
    },
    message: "Không có ảnh gốc hợp lệ để kiểm tra.",
  };

  const { result, aiFailed } = await runPipeline({
    kind: "bill",
    text: BILL_HINT,

    image: {
      base64: parsed.data.imageBase64,
      mediaType,
    },

    originalImage,

    signals: initialSignals,

    /**
     * Callback phải là async vì phân tích ELA
     * có thể cần thời gian xử lý bất đồng bộ.
     */
    finalizeResult: async (pipelineResult, context = {}) => {
      if (context.originalImage) {
        try {
          const report = inspectImageForensics(
            context.originalImage.bytes,
            context.originalImage.mediaType,
          );

          const ela = report.structureValid
            ? await analyzeJpegEla(
              context.originalImage.bytes,
              context.originalImage.mediaType,
            )
            : {
              status: "unavailable" as const,
              message:
                "Không phân tích ELA vì cấu trúc ảnh không hợp lệ.",
              metrics: null,
            };

          forensics = {
            status: "analyzed",
            report,
            ela,
            message: report.structureValid
              ? "Đã kiểm tra cấu trúc ảnh và metadata cơ bản. Kết quả không xác nhận giao dịch ngân hàng."
              : "Phát hiện vấn đề khi kiểm tra cấu trúc ảnh. Đây chưa phải bằng chứng bill giả.",
          };
        } catch {
          forensics = {
            status: "unavailable",
            report: null,
            ela: {
              status: "unavailable",
              message: "Không thể hoàn tất phân tích ELA.",
              metrics: null,
            },
            message: "Không thể hoàn tất kiểm tra ảnh gốc.",
          };
        }
      }

      const reconciliationSignals = reconcileBillExtraction(
        pipelineResult.extracted,
        context.ocrText,
      );

      const ruleSignals = billSignals(
        pipelineResult.extracted,
      );

      const anomalies = [
        ...reconciliationSignals,
        ...ruleSignals,
      ];

      const withAnomalies = applyBillSignals(
        pipelineResult,
        anomalies,
      );

      const finalResult = ensureBalanceReminder(
        withAnomalies,
      );

      return {
        result: finalResult,
        signals: anomalies,
      };
    },
  });

  // ==========================================
  // 8. RESPONSE
  // ==========================================

  return NextResponse.json({
    result,
    aiFailed,
    verification: BILL_VERIFICATION_UNVERIFIED,
    forensics,
  });
}
