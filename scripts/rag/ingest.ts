
// scripts/rag/ingest.ts

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { embedDocument } from "../../lib/rag/embeddings";
import type { RagCategory } from "../../lib/rag/types";

type SeedDocument = {
    slug: string;
    title: string;
    content: string;
    category: RagCategory;
    source_name: string;
    source_url: string | null;
    verified_at: string | null;
    trust_level: "internal";
    status: "published";
};

const ALLOWED_CATEGORIES = new Set<string>([
    "job_scam",
    "impersonation",
    "phishing",
    "otp_safety",
    "investment_scam",
    "fake_payment",
    "general_safety",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
}

function validateDocument(value: unknown): SeedDocument {
    if (!isRecord(value)) {
        throw new Error("RAG_SEED_INVALID_DOCUMENT");
    }

    const {
        slug,
        title,
        content,
        category,
        source_name,
        source_url,
        verified_at,
        trust_level,
        status,
    } = value;

    if (
        typeof slug !== "string" ||
        !/^[a-z0-9-]+$/.test(slug) ||
        typeof title !== "string" ||
        !title.trim() ||
        typeof content !== "string" ||
        !content.trim() ||
        content.length > 8_000 ||
        typeof category !== "string" ||
        !ALLOWED_CATEGORIES.has(category) ||
        typeof source_name !== "string" ||
        !source_name.trim() ||
        (source_url !== null &&
            (typeof source_url !== "string" ||
                !source_url.startsWith("https://"))) ||
        (verified_at !== null && typeof verified_at !== "string") ||
        trust_level !== "internal" ||
        status !== "published"
    ) {
        throw new Error(`RAG_SEED_INVALID_DOCUMENT: ${String(slug)}`);
    }

    return {
        slug,
        title: title.trim(),
        content: content.trim(),
        category: category as RagCategory,
        source_name: source_name.trim(),
        source_url: source_url as string | null,
        verified_at: verified_at as string | null,
        trust_level: "internal",
        status: "published",
    };
}

function getSupabaseConfig() {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!rawUrl || !serviceRoleKey) {
        throw new Error("RAG_INGEST_SUPABASE_CONFIG_MISSING");
    }

    const parsedUrl = new URL(rawUrl);

    if (
        !["https:", "http:"].includes(parsedUrl.protocol) ||
        (parsedUrl.protocol === "http:" &&
            parsedUrl.hostname !== "localhost" &&
            parsedUrl.hostname !== "127.0.0.1") ||
        parsedUrl.pathname !== "/" ||
        parsedUrl.search ||
        parsedUrl.hash
    ) {
        throw new Error("RAG_INGEST_INVALID_SUPABASE_PROJECT_URL");
    }

    return {
        supabaseUrl: rawUrl.replace(/\/+$/, ""),
        serviceRoleKey,
    };
}

async function upsertDocument(
    document: SeedDocument,
    embedding: number[],
    supabaseUrl: string,
    serviceRoleKey: string,
): Promise<void> {
    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        15_000,
    );

    try {
        const response = await fetch(
            `${supabaseUrl}/rest/v1/rag_documents?on_conflict=slug`,
            {
                method: "POST",
                headers: {
                    apikey: serviceRoleKey,
                    Authorization: `Bearer ${serviceRoleKey}`,
                    "Content-Type": "application/json",
                    Prefer: "resolution=merge-duplicates,return=minimal",
                },
                body: JSON.stringify({
                    ...document,
                    embedding,
                    metadata: {
                        managed_by: "trustpay-guard-seed",
                        source_classification: "internal",
                        is_official_source: false,
                    },
                }),
                signal: controller.signal,
            },
        );

        if (!response.ok) {
            const details = (await response.text()).slice(0, 400);

            throw new Error(
                `RAG_INGEST_DATABASE_HTTP_${response.status}: ${details}`,
            );
        }
    } finally {
        clearTimeout(timeout);
    }
}

async function main(): Promise<void> {
    const { supabaseUrl, serviceRoleKey } = getSupabaseConfig();

    const seedPath = resolve(
        process.cwd(),
        "docs/knowledge-base/seed.json",
    );

    const raw = await readFile(seedPath, "utf8");
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error("RAG_SEED_EMPTY_OR_INVALID");
    }

    const documents = parsed.map(validateDocument);
    const slugs = documents.map((document) => document.slug);

    if (new Set(slugs).size !== slugs.length) {
        throw new Error("RAG_SEED_DUPLICATE_SLUG");
    }

    console.log(`RAG ingestion started: ${documents.length} documents`);

    let indexed = 0;

    for (const document of documents) {
        const embeddingInput = [
            `Title: ${document.title}`,
            `Category: ${document.category}`,
            "",
            document.content,
        ].join("\n");

        // Prefix: search_document:
        const embedding = await embedDocument(embeddingInput);

        if (embedding.length !== 768) {
            throw new Error("RAG_INGEST_INVALID_EMBEDDING_DIMENSIONS");
        }

        await upsertDocument(
            document,
            embedding,
            supabaseUrl,
            serviceRoleKey,
        );

        indexed += 1;
        console.log(`[${indexed}/${documents.length}] Indexed: ${document.slug}`);
    }

    console.log(`RAG ingestion completed: ${indexed} documents indexed`);
    console.log("All seed documents are classified as internal.");
}

main().catch((error: unknown) => {
    const message =
        error instanceof Error ? error.message : "UNKNOWN_ERROR";

    console.error(`[RAG_INGEST_FAILED] ${message}`);
    process.exitCode = 1;
});
