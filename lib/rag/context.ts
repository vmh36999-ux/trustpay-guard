
// lib/rag/context.ts

import type { Analysis } from "../ai/schema";
import type { RetrievedKnowledge } from "./types";

const MAX_DOCUMENTS = 4;
const MAX_CONTENT_LENGTH = 1_100;
const MAX_REFERENCE_EVIDENCE = 2;
const MAX_EVIDENCE_ITEMS = 10;

function cleanLabel(value: string, maxLength: number): string {
    return value
        .replace(/[\r\n\t]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maxLength);
}

export function buildRagReferenceContext(
    documents: RetrievedKnowledge[],
): string {
    if (documents.length === 0) {
        return "";
    }

    const references = documents
        .slice(0, MAX_DOCUMENTS)
        .map((document) => ({
            title: document.title.slice(0, 160),
            content: document.content.slice(0, MAX_CONTENT_LENGTH),
            category: document.category,
            source_name: document.source_name,
            source_url: document.source_url,
            verified_at: document.verified_at,
            trust_level: document.trust_level,
            similarity: Number(document.similarity.toFixed(4)),
        }));

    // Escape HTML-like delimiters after JSON serialization.
    // The result remains valid JSON with Unicode escape sequences.
    return JSON.stringify(references, null, 2).replace(
        /[<>&]/g,
        (character) => {
            const escapes: Record<string, string> = {
                "<": "\\u003c",
                ">": "\\u003e",
                "&": "\\u0026",
            };

            return escapes[character];
        },
    );
}

/**
 * Add up to two RAG source references to evidence_used.
 *
 * This function deliberately does not modify:
 * risk_level, confidence, scam_type, reasons, or actions.
 */
export function attachRagReferences(
    analysis: Analysis,
    documents: RetrievedKnowledge[],
): Analysis {
    if (documents.length === 0) {
        return analysis;
    }

    const references = documents
        .slice(0, MAX_REFERENCE_EVIDENCE)
        .map((document) => {
            const title = cleanLabel(document.title, 90);
            const source = cleanLabel(document.source_name, 60);
            const similarity = Math.max(
                0,
                Math.min(1, document.similarity),
            );

            return (
                `Tài liệu RAG tham khảo: "${title}" | ` +
                `Nguồn: ${source} | ` +
                `Similarity: ${similarity.toFixed(2)} | ` +
                `Nhãn nguồn là metadata, không phải xác minh đối tượng.`
            ).slice(0, 300);
        });

    // Keep the final array within AnalysisSchema's max length of 10.
    const existingEvidence = analysis.evidence_used.slice(
        0,
        MAX_EVIDENCE_ITEMS - references.length,
    );

    return {
        ...analysis,
        evidence_used: [
            ...existingEvidence,
            ...references,
        ],
    };
}
