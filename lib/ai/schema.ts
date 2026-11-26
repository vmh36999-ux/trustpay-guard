
import { z } from "zod";

export const SCAM_TYPES = [
  "impersonate_bank",
  "impersonate_police",
  "impersonate_delivery",
  "fake_bill",
  "fake_payment_link",
  "job_scam",
  "investment_scam",
  "romance_scam",
  "refund_scam",
  "relative_emergency",
  "phishing_link",
  "lottery_prize",
  "other",
  "none",
] as const;

/**
 * Các trường dữ liệu được phép trích xuất từ bill.
 */
export const EXTRACTED_FIELD_KEYS = [
  "amount",
  "sender",
  "receiver",
  "bank_name",
  "account_hint",
  "txn_time",
  "txn_id",
] as const;

export type ExtractedField =
  (typeof EXTRACTED_FIELD_KEYS)[number];

const ExtractedFieldSchema = z.enum(EXTRACTED_FIELD_KEYS);

/**
 * Schema kết quả phân tích của TrustPay Guard.
 */
export const AnalysisSchema = z.object({
  risk_level: z.enum([
    "safe",
    "suspicious",
    "dangerous",
  ]),

  confidence: z.number().min(0).max(1),

  scam_type: z.enum(SCAM_TYPES),

  headline: z.string().max(160),

  reasons: z.array(z.string()).min(1).max(5),

  actions: z.array(z.string()).min(1).max(5),

  evidence_used: z.array(z.string()).max(10),

  /**
   * Thông tin giao dịch được trích xuất từ OCR.
   * Chỉ sử dụng khi nội dung thực sự liên quan đến giao dịch.
   */
  extracted: z
    .object({
      amount: z.string().nullable(),

      sender: z.string().nullable(),

      receiver: z.string().nullable(),

      bank_name: z.string().nullable(),

      account_hint: z.string().nullable(),

      txn_time: z.string().nullable(),

      txn_id: z.string().nullable(),

      /**
       * Trường có dấu vết trong văn bản OCR
       * nhưng nội dung không đọc rõ.
       */
      unreadable_fields: z
        .array(ExtractedFieldSchema)
        .max(EXTRACTED_FIELD_KEYS.length),

      /**
       * Không tìm thấy thông tin tương ứng
       * trong văn bản OCR.
       *
       * Không đồng nghĩa chắc chắn ảnh gốc không có trường đó.
       */
      not_detected_fields: z
        .array(ExtractedFieldSchema)
        .max(EXTRACTED_FIELD_KEYS.length),
    })
    .optional(),

  share_message: z.string().max(600),

  limitations: z.string().max(240),
});

export type Analysis = z.infer<typeof AnalysisSchema>;

export type RiskLevel = Analysis["risk_level"];

/**
 * JSON Schema dùng chung cho các loại phân tích.
 *
 * extracted không bắt buộc ở cấp root vì Text/URL
 * không nhất thiết chứa thông tin giao dịch.
 */
const nullableStr = {
  type: ["string", "null"],
  description:
    "Giá trị thực sự trích xuất được hoặc null nếu không đọc được.",
};

export const analysisJsonSchema = {
  type: "object",

  additionalProperties: false,

  properties: {
    risk_level: {
      type: "string",
      enum: ["safe", "suspicious", "dangerous"],
      description:
        "Mức độ rủi ro của nội dung được phân tích.",
    },

    confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
      description:
        "Độ tin cậy của kết quả, trong khoảng từ 0 đến 1.",
    },

    scam_type: {
      type: "string",
      enum: [...SCAM_TYPES],
      description:
        "Loại hình lừa đảo phù hợp nhất với nội dung.",
    },

    headline: {
      type: "string",
      maxLength: 160,
      description:
        "Tiêu đề cảnh báo ngắn gọn, tối đa 160 ký tự.",
    },

    reasons: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      description:
        "Các lý do giải thích kết quả phân tích.",
      items: {
        type: "string",
        maxLength: 400,
      },
    },

    actions: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      description:
        "Các hành động an toàn người dùng nên thực hiện.",
      items: {
        type: "string",
        maxLength: 400,
      },
    },

    evidence_used: {
      type: "array",
      maxItems: 10,
      description:
        "Các bằng chứng thực tế được sử dụng trong phân tích.",
      items: {
        type: "string",
        maxLength: 300,
      },
    },

    extracted: {
      type: "object",

      additionalProperties: false,

      description:
        "Thông tin giao dịch trích xuất từ văn bản OCR. " +
        "Không suy đoán dữ liệu không đọc được.",

      properties: {
        amount: nullableStr,

        sender: nullableStr,

        receiver: nullableStr,

        bank_name: nullableStr,

        account_hint: nullableStr,

        txn_time: nullableStr,

        txn_id: nullableStr,

        unreadable_fields: {
          type: "array",

          maxItems: EXTRACTED_FIELD_KEYS.length,

          description:
            "Trường có dấu vết trong OCR nhưng nội dung bị thiếu hoặc không đọc rõ.",

          items: {
            type: "string",
            enum: [...EXTRACTED_FIELD_KEYS],
          },
        },

        not_detected_fields: {
          type: "array",

          maxItems: EXTRACTED_FIELD_KEYS.length,

          description:
            "Trường không tìm thấy trong văn bản OCR. " +
            "Không đồng nghĩa chắc chắn ảnh gốc không chứa trường đó.",

          items: {
            type: "string",
            enum: [...EXTRACTED_FIELD_KEYS],
          },
        },
      },

      required: [
        "amount",
        "sender",
        "receiver",
        "bank_name",
        "account_hint",
        "txn_time",
        "txn_id",
        "unreadable_fields",
        "not_detected_fields",
      ],
    },

    share_message: {
      type: "string",
      maxLength: 600,
      description:
        "Thông điệp cảnh báo có thể chia sẻ, tối đa 600 ký tự.",
    },

    limitations: {
      type: "string",
      maxLength: 240,
      description:
        "Nêu giới hạn của kết quả phân tích, tối đa 240 ký tự.",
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
 * JSON Schema riêng cho kiểm tra hóa đơn.
 *
 * Khác schema chung:
 * - extracted là trường bắt buộc ở cấp root.
 * - Các trường bên trong extracted vẫn có thể là null.
 *
 * Mục đích: không cho phép model âm thầm bỏ qua
 * phần trích xuất dữ liệu giao dịch khi phân tích Bill.
 */
export const billAnalysisJsonSchema = {
  ...analysisJsonSchema,

  required: [
    ...analysisJsonSchema.required,
    "extracted",
  ],
} as const;

/**
 * Legacy helper: chuyển JSON Schema sang định dạng
 * Gemini responseJsonSchema.
 *
 * Pipeline Ollama hiện tại sử dụng analysisJsonSchema
 * hoặc billAnalysisJsonSchema tùy loại phân tích.
 *
 * Giữ helper này để tránh thay đổi các import cũ
 * nếu còn thành phần khác đang sử dụng.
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
