
// lib/rag/routing.ts

import type { RagCategory } from "./types";

type ScanKind = "text" | "url" | "bill" | "account";

const ROUTING_RULES: {
    category: RagCategory;
    phrases: string[];
}[] = [
        {
            category: "otp_safety",
            phrases: [
                "otp",
                "ma otp",
                "ma xac thuc",
                "ma xac nhan",
                "ma bao mat",
                "chia se ma",
                "doc ma",
                "gui ma",
            ],
        },
        {
            category: "impersonation",
            phrases: [
                "gia danh ngan hang",
                "mao danh ngan hang",
                "tu xung nhan vien ngan hang",
                "nhan vien ngan hang",
                "gia danh cong an",
                "mao danh cong an",
                "tu xung cong an",
                "bo phan bao mat",
            ],
        },
        {
            category: "phishing",
            phrases: [
                "link gia mao",
                "duong link gia mao",
                "website gia mao",
                "trang web gia mao",
                "ten mien gia mao",
                "link dang nhap",
                "duong link ngan hang",
                "yeu cau dang nhap",
                "nhap mat khau qua link",
            ],
        },
        {
            category: "fake_payment",
            phrases: [
                "anh bien nhan",
                "bien nhan chuyen khoan",
                "hoa don chuyen khoan",
                "chua thay tien vao",
                "tien chua vao tai khoan",
                "hoan tien",
                "phi xac minh",
                "phi de nhan tien",
                "yeu cau chuyen them tien",
                "anh chuyen khoan",
            ],
        },
        {
            category: "job_scam",
            phrases: [
                "phi ho so",
                "phi dao tao",
                "dat coc",
                "nop tien de nhan viec",
                "tuyen dung thu phi",
                "ung tuyen dong phi",
                "phi nhan viec",
                "dong phi de ung tuyen",
                "tien dat coc",
            ],
        },
        {
            category: "investment_scam",
            phrases: [
                "cam ket loi nhuan",
                "loi nhuan cao",
                "bao dam loi nhuan",
                "nap tien dau tu",
                "rut loi nhuan",
                "san dau tu",
                "dau tu sinh loi",
                "loi nhuan chac chan",
            ],
        },
    ];

function normalizeForRouting(value: string): string {
    return value
        .toLocaleLowerCase("vi")
        .replace(/đ/g, "d")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

/**
 * Select one relevant Knowledge Base category.
 *
 * If the topic is unclear, return null and skip retrieval.
 * No semantic similarity score is used to classify risk.
 */
export function routeRagCategory(
    query: string,
    kind: ScanKind,
): RagCategory | null {
    // Keep the existing deterministic filters for specialized scans.
    if (kind === "url") return "phishing";
    if (kind === "bill") return "fake_payment";

    const normalized = normalizeForRouting(query);

    if (!normalized) {
        return null;
    }

    const scores = ROUTING_RULES.map((rule) => ({
        category: rule.category,
        score: rule.phrases.filter((phrase) =>
            normalized.includes(phrase),
        ).length,
    }));

    const maxScore = Math.max(
        0,
        ...scores.map((item) => item.score),
    );

    if (maxScore === 0) {
        return null;
    }

    const winners = scores.filter(
        (item) => item.score === maxScore,
    );

    // Ambiguous topic: skip retrieval rather than inject
    // potentially unrelated documents into the AI prompt.
    if (winners.length !== 1) {
        return null;
    }

    return winners[0].category;
}
