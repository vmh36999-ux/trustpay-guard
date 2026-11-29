
// lib/rag/types.ts

export type RagCategory =
    | "job_scam"
    | "impersonation"
    | "phishing"
    | "otp_safety"
    | "investment_scam"
    | "fake_payment"
    | "general_safety";

export type RagTrustLevel =
    | "official"
    | "verified_case"
    | "internal";

export interface RetrievedKnowledge {
    id: string;
    slug: string;
    title: string;
    content: string;
    category: RagCategory;
    source_name: string;
    source_url: string | null;
    verified_at: string | null;
    trust_level: RagTrustLevel;
    similarity: number;
}

export interface RetrieveKnowledgeOptions {
    query: string;
    kind: "text" | "url" | "bill" | "account";
}
