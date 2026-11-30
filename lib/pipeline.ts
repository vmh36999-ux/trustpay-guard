
import { analyze, type ImageInput } from "@/lib/ai/analyze";
import { extractTextFromImage } from "@/lib/ai/ocr";
import { maskSensitive } from "@/lib/privacy/mask";
import { enforceFloor } from "@/lib/ai/guardrail";
import { fallbackFromRules } from "@/lib/ai/fallback";
import { saveScan } from "@/lib/scans";
import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";
import { withTimeout } from "@/lib/async";
import type { ImgType } from "@/lib/image";

const OCR_MAX_CHARS = 6000;

type PipelineFinalization = {
  result: Analysis;
  signals?: Signal[];
};

type PipelineFinalizationContext = {
  /**
   * OCR đã được che dữ liệu nhạy cảm và giới hạn độ dài.
   * Chỉ tồn tại trong RAM của request.
   */
  ocrText?: string;

  /**
   * Ảnh gốc dành cho Image Forensics.
   * Không đưa vào AI, không lưu database.
   */
  originalImage?: {
    bytes: Uint8Array;
    mediaType: ImgType;
  };
};

export async function runPipeline(p: {
  kind: "text" | "url" | "bill" | "account";
  text?: string;
  image?: ImageInput;
  originalImage?: {
    bytes: Uint8Array;
    mediaType: ImgType;
  };
  signals: Signal[];
  userId?: string | null;

  /**
   * Cho phép từng API hoàn thiện kết quả sau AI/fallback
   * nhưng trước khi lưu thống kê.
   *
   * Hỗ trợ cả callback đồng bộ và bất đồng bộ.
   */
  finalizeResult?: (
    result: Analysis,
    context: PipelineFinalizationContext,
  ) => PipelineFinalization | Promise<PipelineFinalization>;
}): Promise<{ result: Analysis; aiFailed: boolean }> {
  let result: Analysis;
  let aiFailed = false;

  let signalsForPersistence: Signal[] = p.signals;
  let safeOcrText: string | undefined;

  let failureStage: "OCR" | "AI" = p.image
    ? "OCR"
    : "AI";

  try {
    const textParts: string[] = [];

    if (p.text?.trim()) {
      textParts.push(maskSensitive(p.text.trim()));
    }

    if (p.image) {
      const extractedText = await extractTextFromImage(
        p.image.base64,
      );

      safeOcrText = maskSensitive(extractedText)
        .slice(0, OCR_MAX_CHARS)
        .trim();

      if (!safeOcrText) {
        throw new Error("OCR_NO_TEXT_DETECTED");
      }

      textParts.push(
        [
          "VĂN BẢN TRÍCH XUẤT TỪ ẢNH BẰNG OCR:",
          safeOcrText,
          "",
          "GIỚI HẠN:",
          "- Văn bản OCR có thể bị thiếu hoặc nhận diện sai ký tự.",
          "- Model chỉ nhận văn bản, không nhận ảnh gốc.",
          "- Không được khẳng định đã kiểm tra font chữ, căn lề hoặc bố cục ảnh.",
          "- Không thể xác nhận giao dịch thành công chỉ từ nội dung OCR.",
        ].join("\n"),
      );
    }

    const analysisText = textParts.join("\n\n").trim();

    if (!analysisText) {
      throw new Error("AI_INPUT_EMPTY");
    }

    failureStage = "AI";

    result = await analyze({
      kind: p.kind,
      text: analysisText,
      signals: p.signals.map((signal) => signal.text),
    });

    result = enforceFloor(result, p.signals);
  } catch {
    console.error("PIPELINE_STAGE_FAILED", {
      stage: failureStage,
    });

    result = fallbackFromRules(p.signals);
    aiFailed = true;
  }

  /**
   * Hoàn thiện kết quả sau cả AI thành công và fallback.
   *
   * Luôn chờ callback hoàn tất trước khi lưu database.
   */
  if (p.finalizeResult) {
    const finalized = await p.finalizeResult(result, {
      ocrText: safeOcrText,
      originalImage: p.originalImage,
    });

    result = finalized.result;

    signalsForPersistence = [
      ...p.signals,
      ...(finalized.signals ?? []),
    ];
  }

  // Lưu kết quả cuối cùng, sau khi đã áp dụng business rules.
  try {
    const saved = await withTimeout(
      saveScan({
        kind: p.kind,
        result,
        signals: [
          ...new Set(
            signalsForPersistence.map(
              (signal) => signal.text,
            ),
          ),
        ],
        userId: p.userId,
      }).then(() => true),
      1500,
      false,
    );

    if (!saved) {
      console.warn(
        "[SCAN_SAVE_TIMEOUT] Database save exceeded 1500ms",
      );
    }
  } catch {
    console.error("[SCAN_SAVE_FAILED]");
  }

  return {
    result,
    aiFailed,
  };
}
