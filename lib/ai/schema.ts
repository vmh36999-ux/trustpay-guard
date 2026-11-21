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

const nullableStr = { type: ["string", "null"] };

export const analysisJsonSchema = {
  type: "object",
  properties: {
    risk_level: { type: "string", enum: ["safe", "suspicious", "dangerous"] },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    scam_type: { type: "string", enum: [...SCAM_TYPES] },
    headline: { type: "string" },
    reasons: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
    actions: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
    evidence_used: { type: "array", items: { type: "string" }, maxItems: 10 },
    extracted: {
      type: "object",
      properties: {
        amount: nullableStr, sender: nullableStr, receiver: nullableStr,
        account_hint: nullableStr, txn_time: nullableStr, txn_id: nullableStr,
      },
    },
    share_message: { type: "string" },
    limitations: { type: "string" },
  },
  required: [
    "risk_level", "confidence", "scam_type", "headline", "reasons",
    "actions", "evidence_used", "share_message", "limitations",
  ],
} as const;
