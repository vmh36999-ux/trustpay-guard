
import {
  AnalysisSchema,
  analysisJsonSchema,
  billAnalysisJsonSchema,
  type Analysis,
} from "./schema";

import { SYSTEM_PROMPT, BILL_HINT } from "./prompts";
import { normalizeToolInput } from "./normalize";

const REQUEST_TIMEOUT_MS = 90_000;
const DEADLINE_MS = 110_000;
const MIN_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 2;
const RETRY_BASE_DELAY_MS = 1_000;

export type ImageInput = {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
};

export type AnalyzeOpts = {
  kind: "text" | "url" | "bill" | "account";
  text?: string;
  image?: ImageInput;
  signals: string[];
};

class AIOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIOutputError";
  }
}

class OllamaHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(`OLLAMA_HTTP_${status}: ${message}`);
    this.name = "OllamaHttpError";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function baseUrl(): string {
  const value =
    process.env.OLLAMA_BASE_URL?.trim() ||
    "http://127.0.0.1:11434";

  return value.replace(/\/+$/, "");
}

function model(): string {
  return process.env.OLLAMA_MODEL?.trim() || "qwen3:1.7b";
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function isRetryable(error: unknown): boolean {
  if (error instanceof AIOutputError) {
    return true;
  }

  if (error instanceof OllamaHttpError) {
    return (
      error.status === 408 ||
      error.status === 409 ||
      error.status >= 500
    );
  }

  if (!(error instanceof Error)) {
    return false;
  }

  return /timeout|abort|fetch failed|network|econnrefused|econnreset|socket/i.test(
    `${error.name} ${error.message}`,
  );
}

function sanitizeUserContent(value: string): string {
  return value.replace(/<\/?user_content\b[^>]*>/gi, "");
}

/**
 * Gửi request đến Ollama.
 *
 * - Text, URL, account: sử dụng schema chung.
 * - Bill: sử dụng schema riêng, bắt buộc extracted.
 */
async function requestOllama(
  prompt: string,
  timeoutMs: number,
  kind: AnalyzeOpts["kind"],
): Promise<string> {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    timeoutMs,
  );

  try {
    const response = await fetch(`${baseUrl()}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,

      body: JSON.stringify({
        model: model(),

        messages: [
          {
            role: "system",
            content: SYSTEM_PROMPT,
          },
          {
            role: "user",
            content: prompt,
          },
        ],

        // Chọn JSON Schema theo loại phân tích.
        format:
          kind === "bill"
            ? billAnalysisJsonSchema
            : analysisJsonSchema,

        // Không sử dụng streaming.
        stream: false,

        // Yêu cầu Qwen tắt chế độ thinking.
        think: false,

        // Giữ model trong bộ nhớ để request tiếp theo nhanh hơn.
        keep_alive: "5m",

        options: {
          temperature: 0.1,
          num_predict: 1200,
          num_ctx: 4096,
        },
      }),
    });

    const responseText = await response.text();

    let payload: unknown;

    try {
      payload = JSON.parse(responseText);
    } catch {
      if (!response.ok) {
        throw new OllamaHttpError(
          response.status,
          responseText.slice(0, 300) || response.statusText,
        );
      }

      throw new AIOutputError(
        "OLLAMA_INVALID_RESPONSE_JSON",
      );
    }

    if (!response.ok) {
      const errorMessage =
        isRecord(payload) && typeof payload.error === "string"
          ? payload.error
          : response.statusText;

      throw new OllamaHttpError(
        response.status,
        errorMessage,
      );
    }

    const message =
      isRecord(payload) && isRecord(payload.message)
        ? payload.message
        : undefined;

    const content =
      message && typeof message.content === "string"
        ? message.content.trim()
        : "";

    if (!content) {
      throw new AIOutputError("OLLAMA_EMPTY_RESPONSE");
    }

    return content;
  } finally {
    clearTimeout(timeout);
  }
}

export async function analyze(
  opts: AnalyzeOpts,
): Promise<Analysis> {
  // Qwen3:1.7b là model văn bản, không đọc trực tiếp ảnh.
  // Ảnh phải được OCR trước khi gửi nội dung cho model.
  if (opts.image) {
    throw new Error(
      "AI_IMAGE_NOT_SUPPORTED: Cần OCR ảnh trước khi gửi nội dung cho model văn bản.",
    );
  }

  const safeText = opts.text
    ? sanitizeUserContent(opts.text)
    : "";

  const prompt = [
    `LOẠI KIỂM TRA: ${opts.kind}`,

    `TÍN HIỆU HỆ THỐNG:\n${
      opts.signals.length > 0
        ? opts.signals.map((signal) => `- ${signal}`).join("\n")
        : "- Không có tín hiệu bổ sung từ hệ thống."
    }`,

    opts.kind === "bill" ? BILL_HINT : "",

    safeText
      ? `<user_content>\n${safeText}\n</user_content>`
      : "",

    "Hãy phân tích dữ liệu được cung cấp.",
    "Trả về duy nhất một JSON hợp lệ theo JSON Schema đã cung cấp.",
    "Không thêm Markdown hoặc giải thích bên ngoài JSON.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const startedAt = Date.now();
  let lastError: unknown;

  for (
    let attempt = 1;
    attempt <= MAX_ATTEMPTS;
    attempt++
  ) {
    const remainingMs =
      DEADLINE_MS - (Date.now() - startedAt);

    if (remainingMs < MIN_TIMEOUT_MS) {
      throw new Error("AI_DEADLINE_EXCEEDED");
    }

    try {
      const requestTimeout = Math.min(
        REQUEST_TIMEOUT_MS,
        remainingMs,
      );

      const responseText = await requestOllama(
        prompt,
        requestTimeout,
        opts.kind,
      );

      let raw: unknown;

      try {
        raw = JSON.parse(responseText);
      } catch {
        throw new AIOutputError("AI_INVALID_JSON");
      }

      const normalized = normalizeToolInput(raw);

      // Bill bắt buộc phải có object extracted sau Normalize.
      // Không chấp nhận model âm thầm bỏ qua dữ liệu giao dịch.
      if (
        opts.kind === "bill" &&
        (
          !isRecord(normalized) ||
          !isRecord(normalized.extracted)
        )
      ) {
        throw new AIOutputError(
          "AI_BILL_EXTRACTED_MISSING",
        );
      }

      const parsed = AnalysisSchema.safeParse(normalized);

      if (!parsed.success) {
        const fields = parsed.error.issues
          .map((issue) => issue.path.join(".") || "root")
          .join(", ");

        throw new AIOutputError(
          `AI_SCHEMA_INVALID: ${fields}`,
        );
      }

      return parsed.data;
    } catch (error) {
      lastError = error;

      const deadlineExceeded =
        Date.now() - startedAt >= DEADLINE_MS;

      if (
        attempt >= MAX_ATTEMPTS ||
        !isRetryable(error) ||
        deadlineExceeded
      ) {
        throw error;
      }

      const retryDelayMs =
        RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);

      const remainingAfterDelay =
        DEADLINE_MS -
        (Date.now() - startedAt) -
        retryDelayMs;

      if (remainingAfterDelay < MIN_TIMEOUT_MS) {
        throw error;
      }

      console.warn(
        `Ollama request failed. Retry ${attempt + 1}/${MAX_ATTEMPTS} ` +
        `after ${retryDelayMs / 1000}s.`,
      );

      await sleep(retryDelayMs);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("AI_ANALYSIS_FAILED");
}
