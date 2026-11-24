import { z } from "zod";
import { Type, type FunctionDeclaration } from "@google/genai";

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

export const analysisJsonSchema: FunctionDeclaration = {
  name: "report_analysis",
  description: "Báo cáo kết quả phân tích rủi ro lừa đảo",
  parameters: {
    type: Type.OBJECT,
    properties: {
      risk_level: { type: Type.STRING, enum: ["safe", "suspicious", "dangerous"] },
      confidence: { type: Type.NUMBER },
      scam_type: { type: Type.STRING, enum: [...SCAM_TYPES] },
      headline: { type: Type.STRING },
      reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
      actions: { type: Type.ARRAY, items: { type: Type.STRING } },
      evidence_used: { type: Type.ARRAY, items: { type: Type.STRING } },
      extracted: {
        type: Type.OBJECT,
        properties: {
          amount: { type: Type.STRING, nullable: true },
          sender: { type: Type.STRING, nullable: true },
          receiver: { type: Type.STRING, nullable: true },
          account_hint: { type: Type.STRING, nullable: true },
          txn_time: { type: Type.STRING, nullable: true },
          txn_id: { type: Type.STRING, nullable: true },
        },
      },
      share_message: { type: Type.STRING },
      limitations: { type: Type.STRING },
    },
    required: [
      "risk_level", "confidence", "scam_type", "headline", "reasons",
      "actions", "evidence_used", "share_message", "limitations",
    ],
  },
};
