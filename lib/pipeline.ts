
import { analyze, type ImageInput } from "@/lib/ai/analyze";
import { extractTextFromImage } from "@/lib/ai/ocr";
import { maskSensitive } from "@/lib/privacy/mask";
import { enforceFloor } from "@/lib/ai/guardrail";
import { fallbackFromRules } from "@/lib/ai/fallback";
import { saveScan } from "@/lib/scans";
import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";
import { withTimeout } from "@/lib/async";

// UPDATED: Giới hạn văn bản OCR để tránh vượt context của model local.
const OCR_MAX_CHARS = 6000;

export async function runPipeline(p: {
  kind: "text" | "url" | "bill" | "account";
  text?: string; // Nội dung đã được che dữ liệu nhạy cảm
  image?: ImageInput;
  signals: Signal[];
  userId?: string | null;
}): Promise<{ result: Analysis; aiFailed: boolean }> {
  let result: Analysis;
  let aiFailed = false;

  // UPDATED: Phân biệt lỗi OCR và lỗi AI trong log.
  let failureStage: "OCR" | "AI" = p.image ? "OCR" : "AI";

  try {
    const textParts: string[] = [];

    // UPDATED: Che dữ liệu đầu vào thêm một lần trước khi gửi AI.
    if (p.text?.trim()) {
      textParts.push(maskSensitive(p.text.trim()));
    }

    // UPDATED: OCR ảnh trước khi đưa nội dung cho Qwen.
    if (p.image) {
      const extractedText = await extractTextFromImage(
        p.image.base64,
      );

      const safeOcrText = maskSensitive(extractedText)
        .slice(0, OCR_MAX_CHARS)
        .trim();

      if (!safeOcrText) {
        throw new Error("OCR_NO_TEXT_DETECTED");
      }

      // UPDATED: Nói rõ cho Qwen biết đây là dữ liệu OCR,
      // có thể sai ký tự và không phải bằng chứng xác minh giao dịch.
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

    // UPDATED: OCR đã xong, chuyển sang giai đoạn gọi AI.
    failureStage = "AI";

    result = await analyze({
      kind: p.kind,
      text: analysisText,
      signals: p.signals.map((s) => s.text),
      // Không truyền image vào Qwen text-only.
    });

    result = enforceFloor(result, p.signals);
  } catch (e) {
    const message =
      e instanceof Error ? e.message : "Unknown error";

    console.error(`${failureStage}_FAILED`, message);

    // Giữ cơ chế fallback hiện tại khi OCR hoặc AI lỗi.
    result = fallbackFromRules(p.signals);
    aiFailed = true;
  }

  // Lưu thống kê không được làm chậm phản hồi của người dùng.
  // Chờ tối đa 1,5 giây; nếu DB lỗi hoặc chậm thì bỏ qua.
  try {
    const saved = await withTimeout(
      saveScan({
        kind: p.kind,
        result,
        signals: p.signals.map((s) => s.text),
        userId: p.userId,
      }).then(() => true),
      1500,
      false,
    );

    if (!saved) {
      console.warn("[SCAN_SAVE_TIMEOUT] Database save exceeded 1500ms");
    }
  } catch (error) {
    console.error(
      "[SCAN_SAVE_FAILED]",
      error instanceof Error ? error.message : "Unknown error",
    );
  }

  return { result, aiFailed };
}
