import {
  GoogleGenAI,
  Type,
  FunctionCallingConfigMode,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { AnalysisSchema, analysisJsonSchema, type Analysis } from "./schema";
import { SYSTEM_PROMPT } from "./prompts";

let _client: GoogleGenAI | null = null;
function client() {
  if (!_client)
    _client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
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
  if (process.env.AI_MOCK === "true") {
    return mockAnalyze(opts);
  }

  const parts: Part[] = [];
  if (opts.image) {
    parts.push({
      inlineData: {
        mimeType: opts.image.mediaType,
        data: opts.image.base64,
      },
    });
  }
  parts.push({
    text: [
      `LOẠI KIỂM TRA: ${opts.kind}`,
      `TÍN HIỆU HỆ THỐNG:\n${
        opts.signals.length
          ? opts.signals.map((s) => `- ${s}`).join("\n")
          : "- (không có)"
      }`,
      opts.text ? `<user_content>\n${opts.text}\n</user_content>` : "",
      "Hãy phân tích và gọi công cụ report_analysis.",
    ]
      .filter(Boolean)
      .join("\n\n"),
  });

  const call = () =>
    client().models.generateContent({
      model: process.env.GEMINI_MODEL_MAIN!,
      contents: parts,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        tools: [
          {
            functionDeclarations: [analysisJsonSchema],
          },
        ],
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode.ANY,
            allowedFunctionNames: ["report_analysis"],
          },
        },
      },
    });

  async function callWithRetry(maxRetries = 4) {
    let lastErr: unknown;
    for (let i = 0; i <= maxRetries; i++) {
      try {
        return await call();
      } catch (e) {
        lastErr = e;
        const msg = String(e);
        const retriable =
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("429");
        if (!retriable || i === maxRetries) break;
        const delayMs = 1000 * Math.pow(2, i); // 1s, 2s, 4s, 8s
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
    throw lastErr;
  }

  const res = await callWithRetry();

  const callBlock =
    res.functionCalls?.find((fc) => fc.name === "report_analysis") ??
    res.functionCalls?.[0];
  if (!callBlock || !callBlock.args) throw new Error("AI_NO_TOOL_OUTPUT");
  const parsed = AnalysisSchema.safeParse(callBlock.args);
  if (!parsed.success) throw new Error("AI_SCHEMA_INVALID");
  return parsed.data;
}

function mockAnalyze(opts: AnalyzeOpts): Analysis {
  const hasDangerSignal = opts.signals.some((s) =>
    /otp|mật khẩu|giả danh|lừa|phishing|dangerous/i.test(s)
  );
  const hasSuspiciousSignal = opts.signals.length > 0 && !hasDangerSignal;
  const risk_level = hasDangerSignal
    ? "dangerous"
    : hasSuspiciousSignal
      ? "suspicious"
      : "safe";

  return {
    risk_level,
    confidence: 0.5,
    scam_type: hasDangerSignal ? "phishing_link" : "none",
    headline: `[MOCK] Kết quả phân tích rủi ro: ${risk_level}`,
    reasons:
      opts.signals.length > 0
        ? opts.signals.slice(0, 5)
        : ["[MOCK] Đây là dữ liệu phân tích giả lập khi chạy chế độ mock."],
    actions: [
      "[MOCK] Đây là kết quả giả lập để thử nghiệm pipeline, không phản ánh rủi ro thật.",
      "[MOCK] Hãy kiểm tra lại với API thật khi cần đánh giá chính xác.",
    ],
    evidence_used: opts.signals.slice(0, 10),
    extracted:
      opts.kind === "bill"
        ? {
            amount: "500.000 VND",
            sender: "NGUYEN VAN A",
            receiver: "TRAN THI B",
            account_hint: "****1234",
            txn_time: new Date().toISOString(),
            txn_id: "MOCK12345678",
          }
        : undefined,
    share_message:
      "[MOCK] Tin nhắn chia sẻ giả lập từ TrustPay Guard, không phải kết quả AI thật.",
    limitations:
      "[MOCK] Kết quả từ chế độ giả lập mock, không kết nối AI thật.",
  };
}
