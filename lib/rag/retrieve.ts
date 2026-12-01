
// lib/rag/retrieve.ts

import "server-only";

import { embedQuery } from "./embeddings";
import { routeRagCategory } from "./routing";

import type {
    RagCategory,
    RagTrustLevel,
    RetrievedKnowledge,
    RetrieveKnowledgeOptions,
} from "./types";

const DEFAULT_THRESHOLD = 0.62;
const DEFAULT_MATCH_COUNT = 4;
const MAX_QUERY_LENGTH = 6_000;

// Timeout tối đa cho embedding Ollama.
const EMBEDDING_TIMEOUT_MS = 8_000;

// Timeout tối đa cho truy vấn Supabase.
const REQUEST_TIMEOUT_MS = 7_000;

// Tổng ngân sách thời gian cho toàn bộ quá trình RAG.
const TOTAL_TIMEOUT_MS = 12_000;

const RAG_CATEGORIES: RagCategory[] = [
    "job_scam",
    "impersonation",
    "phishing",
    "otp_safety",
    "investment_scam",
    "fake_payment",
    "general_safety",
];

const TRUST_LEVELS: RagTrustLevel[] = [
    "official",
    "verified_case",
    "internal",
];

function isRagCategory(value: unknown): value is RagCategory {
    return (
        typeof value === "string" &&
        RAG_CATEGORIES.includes(value as RagCategory)
    );
}

function isTrustLevel(value: unknown): value is RagTrustLevel {
    return (
        typeof value === "string" &&
        TRUST_LEVELS.includes(value as RagTrustLevel)
    );
}

function getThreshold(): number {
    const value = Number(process.env.RAG_MATCH_THRESHOLD);

    if (!Number.isFinite(value)) {
        return DEFAULT_THRESHOLD;
    }

    return Math.min(Math.max(value, 0), 1);
}

function getMatchCount(): number {
    const value = Number.parseInt(
        process.env.RAG_MATCH_COUNT ?? "",
        10,
    );

    if (!Number.isFinite(value)) {
        return DEFAULT_MATCH_COUNT;
    }

    return Math.min(Math.max(value, 1), 8);
}

function getRetrievedKnowledge(
    row: unknown,
): RetrievedKnowledge | null {
    if (typeof row !== "object" || row === null) {
        return null;
    }

    const data = row as Record<string, unknown>;

    if (
        typeof data.id !== "string" ||
        typeof data.slug !== "string" ||
        typeof data.title !== "string" ||
        typeof data.content !== "string" ||
        typeof data.source_name !== "string" ||
        !isRagCategory(data.category) ||
        !isTrustLevel(data.trust_level) ||
        typeof data.similarity !== "number" ||
        !Number.isFinite(data.similarity)
    ) {
        return null;
    }

    return {
        id: data.id,
        slug: data.slug,
        title: data.title,
        content: data.content,
        category: data.category,
        source_name: data.source_name,
        source_url:
            typeof data.source_url === "string"
                ? data.source_url
                : null,
        verified_at:
            typeof data.verified_at === "string"
                ? data.verified_at
                : null,
        trust_level: data.trust_level,
        similarity: data.similarity,
    };
}

export async function retrieveKnowledge(
    options: RetrieveKnowledgeOptions,
): Promise<RetrievedKnowledge[]> {
    // Chỉ chạy RAG khi chủ động bật trong environment.
    if (process.env.RAG_ENABLED?.toLowerCase() !== "true") {
        return [];
    }

    const query = options.query
        .trim()
        .slice(0, MAX_QUERY_LENGTH);

    if (query.length < 12) {
        return [];
    }

    // Xác định category trước khi gọi Ollama.
    const category = routeRagCategory(query, options.kind);

    if (!category) {
        return [];
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        ?.trim()
        .replace(/\/+$/, "");

    const serviceRoleKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl || !serviceRoleKey) {
        console.warn("[RAG_RETRIEVAL_SKIPPED] SUPABASE_CONFIG_MISSING");
        return [];
    }

    let rpcTimeout: ReturnType<typeof setTimeout> | undefined;

    try {
        // Deadline tổng bắt đầu trước khi gọi embedding.
        const deadlineAt = Date.now() + TOTAL_TIMEOUT_MS;

        // 1. Tạo embedding trong giới hạn thời gian còn lại.
        const embeddingTimeoutMs = Math.min(
            EMBEDDING_TIMEOUT_MS,
            deadlineAt - Date.now(),
        );

        if (embeddingTimeoutMs <= 0) {
            console.warn("[RAG_RETRIEVAL_SKIPPED] TOTAL_TIMEOUT");
            return [];
        }

        const embedding = await embedQuery(
            query,
            embeddingTimeoutMs,
        );

        // 2. Tính ngân sách còn lại cho Supabase.
        const remainingMs = deadlineAt - Date.now();

        if (remainingMs <= 0) {
            console.warn("[RAG_RETRIEVAL_SKIPPED] TOTAL_TIMEOUT");
            return [];
        }

        const rpcTimeoutMs = Math.min(
            REQUEST_TIMEOUT_MS,
            remainingMs,
        );

        const rpcController = new AbortController();

        rpcTimeout = setTimeout(
            () => rpcController.abort(),
            rpcTimeoutMs,
        );

        // 3. Tìm tài liệu đã publish trong Supabase.
        const response = await fetch(
            `${supabaseUrl}/rest/v1/rpc/match_rag_documents`,
            {
                method: "POST",
                headers: {
                    apikey: serviceRoleKey,
                    Authorization: `Bearer ${serviceRoleKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    query_embedding: embedding,
                    match_threshold: getThreshold(),
                    match_count: getMatchCount(),
                    filter_category: category,
                }),
                signal: rpcController.signal,
                cache: "no-store",
            },
        );

        if (!response.ok) {
            console.warn(
                `[RAG_RETRIEVAL_SKIPPED] SUPABASE_HTTP_${response.status}`,
            );
            return [];
        }

        const rows: unknown = await response.json();

        if (!Array.isArray(rows)) {
            console.warn("[RAG_RETRIEVAL_SKIPPED] INVALID_RESPONSE");
            return [];
        }

        // 4. Kiểm tra dữ liệu Supabase trả về.
        return rows
            .map(getRetrievedKnowledge)
            .filter(
                (item): item is RetrievedKnowledge => item !== null,
            )
            .slice(0, getMatchCount());
    } catch (error) {
        const code =
            error instanceof Error &&
                error.message === "RAG_EMBED_TIMEOUT"
                ? "EMBEDDING_TIMEOUT"
                : error instanceof Error &&
                    error.name === "AbortError"
                    ? "SUPABASE_TIMEOUT"
                    : "REQUEST_FAILED";

        console.warn(`[RAG_RETRIEVAL_SKIPPED] ${code}`);

        // RAG thất bại mềm: AI chính vẫn có thể tiếp tục.
        return [];
    } finally {
        if (rpcTimeout) {
            clearTimeout(rpcTimeout);
        }
    }
}
