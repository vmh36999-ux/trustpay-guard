
// lib/rag/embeddings.ts

const DEFAULT_DIMENSIONS = 768;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_INPUT_LENGTH = 8_000;

interface OllamaEmbedResponse {
    embeddings?: number[][];
}

function getOllamaBaseUrl(): string {
    return (
        process.env.OLLAMA_BASE_URL?.trim() ||
        "http://127.0.0.1:11434"
    ).replace(/\/+$/, "");
}

function getOllamaHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
    };

    const token = process.env.OLLAMA_GATEWAY_TOKEN?.trim();

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    return headers;
}

function getEmbeddingModel(): string {
    return (
        process.env.OLLAMA_EMBED_MODEL?.trim() ||
        "nomic-embed-text"
    );
}

export async function embedText(
    input: string,
    timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<number[]> {
    const text = input.trim().slice(0, MAX_INPUT_LENGTH);

    if (text.length < 1) {
        throw new Error("RAG_EMBED_EMPTY_INPUT");
    }

    const effectiveTimeoutMs = Math.max(
        1,
        Math.min(REQUEST_TIMEOUT_MS, timeoutMs),
    );

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        effectiveTimeoutMs,
    );

    try {
        const response = await fetch(
            `${getOllamaBaseUrl()}/api/embed`,
            {
                method: "POST",
                headers: getOllamaHeaders(),
                body: JSON.stringify({
                    model: getEmbeddingModel(),
                    input: text,
                    truncate: false,
                    keep_alive: "5m",
                }),
                signal: controller.signal,
                cache: "no-store",
            },
        );

        if (!response.ok) {
            throw new Error(
                `RAG_EMBED_HTTP_${response.status}`,
            );
        }

        const data =
            (await response.json()) as OllamaEmbedResponse;

        const embedding = data.embeddings?.[0];

        if (
            !Array.isArray(embedding) ||
            embedding.length !== DEFAULT_DIMENSIONS ||
            !embedding.every(
                (value) =>
                    typeof value === "number" &&
                    Number.isFinite(value),
            )
        ) {
            throw new Error("RAG_EMBED_INVALID_VECTOR");
        }

        return embedding;
    } catch (error) {
        if (
            error instanceof Error &&
            error.name === "AbortError"
        ) {
            throw new Error("RAG_EMBED_TIMEOUT");
        }

        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

export function embedQuery(
    input: string,
    timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<number[]> {
    return embedText(
        `search_query: ${input}`,
        timeoutMs,
    );
}

export function embedDocument(
    input: string,
): Promise<number[]> {
    return embedText(`search_document: ${input}`);
}
