import { z } from "zod";

export const SCAM_TYPES = [
  "impersonate_bank", "impersonate_police", "impersonate_delivery",
  "fake_bill", "fake_payment_link", "job_scam", "investment_scam",
  "romance_scam", "refund_scam", "relative_emergency", "phishing_link",
  "lottery_prize", "other", "none",
] as const;

export const AnalysisSchema = z.object({
  risk_level: z.enum(["safe", "suspicious", "dangerous"]),
  confidence: z.number().min(0).max(1),
  scam_type: z.enum(SCAM_TYPES),
  headline: z.string().max(160),
  reasons: z.array(z.string()).min(1).max(5),
  actions: z.array(z.string()).min(1).max(5),
  evidence_used: z.array(z.string()).max(10),
  extracted: z
    .object({
      amount: z.string().nullable(),
      sender: z.string().nullable(),
      receiver: z.string().nullable(),
      account_hint: z.string().nullable(),
      txn_time: z.string().nullable(),
      txn_id: z.string().nullable(),
    })
    .optional(),
  share_message: z.string().max(600),
  limitations: z.string().max(240),
});

export type Analysis = z.infer<typeof AnalysisSchema>;
export type RiskLevel = Analysis["risk_level"];


const nullableStr = {
  type: ["string", "null"],
  description: "Giá trị trích xuất được hoặc null nếu không tìm thấy.",
};

export const analysisJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    risk_level: {
      type: "string",
      enum: ["safe", "suspicious", "dangerous"],
      description: "Mức độ rủi ro của nội dung được phân tích.",
    },
    confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
      description: "Độ tin cậy của kết quả, trong khoảng từ 0 đến 1.",
    },
    scam_type: {
      type: "string",
      enum: [...SCAM_TYPES],
      description: "Loại hình lừa đảo phù hợp nhất với nội dung.",
    },
    headline: {
      type: "string",
      maxLength: 160,
      description: "Tiêu đề cảnh báo ngắn gọn, tối đa 160 ký tự.",
    },
    reasons: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      description: "Các lý do giải thích kết quả phân tích.",
      items: {
        type: "string",
        maxLength: 400,
      },
    },
    actions: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      description: "Các hành động an toàn người dùng nên thực hiện.",
      items: {
        type: "string",
        maxLength: 400,
      },
    },
    evidence_used: {
      type: "array",
      maxItems: 10,
      description: "Các bằng chứng thực tế được sử dụng trong phân tích.",
      items: {
        type: "string",
        maxLength: 300,
      },
    },
    extracted: {
      type: "object",
      additionalProperties: false,
      description:
        "Thông tin giao dịch trích xuất được. Chỉ cung cấp khi nội dung có thông tin giao dịch.",
      properties: {
        amount: nullableStr,
        sender: nullableStr,
        receiver: nullableStr,
        account_hint: nullableStr,
        txn_time: nullableStr,
        txn_id: nullableStr,
      },
      required: [
        "amount",
        "sender",
        "receiver",
        "account_hint",
        "txn_time",
        "txn_id",
      ],
    },
    share_message: {
      type: "string",
      maxLength: 600,
      description: "Thông điệp cảnh báo có thể chia sẻ, tối đa 600 ký tự.",
    },
    limitations: {
      type: "string",
      maxLength: 240,
      description: "Nêu giới hạn của kết quả phân tích, tối đa 240 ký tự.",
    },
  },
  required: [
    "risk_level",
    "confidence",
    "scam_type",
    "headline",
    "reasons",
    "actions",
    "evidence_used",
    "share_message",
    "limitations",
  ],
} as const;
/**
 * Convert JSON Schema sang định dạng Gemini hỗ trợ.
 *
 * - Bỏ maxLength vì Gemini responseJsonSchema
 *   không hỗ trợ thuộc tính này.
 * - Chuyển nullable type thành anyOf.
 *
 * Giới hạn dữ liệu vẫn được Zod kiểm tra sau khi nhận response.
 */
function toGeminiSchema(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(toGeminiSchema);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  for (const [key, child] of Object.entries(source)) {
    if (key === "maxLength") continue;

    if (key === "type" && Array.isArray(child)) {
      result.anyOf = child.map((type) => ({ type }));
      continue;
    }

    result[key] = toGeminiSchema(child);
  }

  return result;
}

export const geminiAnalysisJsonSchema =
  toGeminiSchema(analysisJsonSchema);

