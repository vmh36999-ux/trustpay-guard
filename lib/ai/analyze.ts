
import Anthropic from "@anthropic-ai/sdk";
import {
  AnalysisSchema,
  analysisJsonSchema,
  type Analysis,
} from "./schema";
import { SYSTEM_PROMPT } from "./prompts";

let _client: Anthropic | null = null;

function client(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY_MISSING");
  }

  _client ??= new Anthropic({ apiKey });

  return _client;
}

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

export async function analyze(opts: AnalyzeOpts): Promise<Analysis> {
  // Kiểm tra API Key trước khi tạo request.
  // Nếu chưa cấu hình, pipeline sẽ chuyển sang fallback.
  const anthropic = client();

  const content: Anthropic.ContentBlockParam[] = [];

  if (opts.image) {
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: opts.image.mediaType,
        data: opts.image.base64,
      },
    });
  }

  content.push({
    type: "text",
    text: [
      `LOẠI KIỂM TRA: ${opts.kind}`,
      `TÍN HIỆU HỆ THỐNG:\n${opts.signals.length
        ? opts.signals.map((s) => `- ${s}`).join("\n")
        : "- (không có)"
      }`,
      opts.text
        ? `<user_content>\n${opts.text}\n</user_content>`
        : "",
      "Hãy phân tích và gọi công cụ report_analysis.",
    ]
      .filter(Boolean)
      .join("\n\n"),
  });

  const call = () =>
    anthropic.messages.create(
      {
        model: process.env.ANTHROPIC_MODEL_MAIN!,
        max_tokens: 1200,
        system: SYSTEM_PROMPT,
        tools: [
          {
            name: "report_analysis",
            description: "Báo cáo kết quả phân tích rủi ro lừa đảo",
            input_schema:
              analysisJsonSchema as unknown as Anthropic.Tool.InputSchema,
          },
        ],
        tool_choice: {
          type: "tool",
          name: "report_analysis",
        },
        messages: [{ role: "user", content }],
      },
      { timeout: 30_000 }
    );

  let res: Awaited<ReturnType<typeof call>>;

  try {
    res = await call();
  } catch (error) {
    const status =
      typeof error === "object" &&
        error !== null &&
        "status" in error &&
        typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : undefined;

    // Chỉ retry lỗi giới hạn tốc độ hoặc lỗi máy chủ.
    // Không retry lỗi API Key, request sai hoặc lỗi xác thực.
    const shouldRetry =
      status === 429 || (status !== undefined && status >= 500);

    if (!shouldRetry) {
      throw error;
    }

    res = await call();
  }

  const block = res.content.find((b) => b.type === "tool_use");

  if (!block || block.type !== "tool_use") {
    throw new Error("AI_NO_TOOL_OUTPUT");
  }

  const parsed = AnalysisSchema.safeParse(block.input);

  if (!parsed.success) {
    throw new Error("AI_SCHEMA_INVALID");
  }

  return parsed.data;
}
