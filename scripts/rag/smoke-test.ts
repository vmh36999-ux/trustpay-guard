
import { embedQuery } from "../../lib/rag/embeddings";
import { routeRagCategory } from "../../lib/rag/routing";
type SmokeCase = {
    id: string;
    query: string;
    kind: "text" | "url" | "bill" | "account";
};

type MatchRow = {
    slug: string;
    category: string;
    similarity: number;
    trust_level: string;
};


const cases: SmokeCase[] = [
    {
        id: "otp",
        query: "Người gọi tự xưng nhân viên ngân hàng yêu cầu tôi đọc mã OTP để xác thực và nhận tiền.",
        kind: "text",
    },
    {
        id: "phishing",
        query: "Tin nhắn gửi đường link giả mạo ngân hàng yêu cầu đăng nhập và nhập thông tin tài khoản.",
        kind: "text",
    },
    {
        id: "fake-payment",
        query: "Người mua gửi ảnh biên nhận chuyển khoản và yêu cầu người bán giao hàng ngay dù chưa thấy tiền vào tài khoản.",
        kind: "bill",
    },
    {
        id: "job-scam",
        query: "Nhà tuyển dụng yêu cầu ứng viên đóng tiền đặt cọc và phí hồ sơ trước khi được nhận việc.",
        kind: "text",
    },
    {
        id: "benign-delivery",
        query: "Đơn hàng của bạn đã được giao thành công. Cảm ơn bạn đã mua hàng.",
        kind: "text",
    },
    {
        id: "unrelated-greeting",
        query: "Xin chào, chúc bạn một ngày làm việc vui vẻ và nhiều năng lượng.",
        kind: "text",
    },
];


function getConfig() {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!rawUrl || !serviceRoleKey) {
        throw new Error("RAG_SMOKE_SUPABASE_CONFIG_MISSING");
    }

    return {
        url: rawUrl.replace(/\/+$/, ""),
        key: serviceRoleKey,
    };
}

async function main() {
    const { url, key } = getConfig();

    const threshold = Math.min(
        Math.max(
            Number(process.env.RAG_MATCH_THRESHOLD ?? 0.62),
            0,
        ),
        1,
    );

    const matchCount = Math.min(
        Math.max(
            Number.parseInt(
                process.env.RAG_MATCH_COUNT ?? "4",
                10,
            ) || 4,
            1,
        ),
        8,
    );

    console.log("RAG retrieval smoke test");
    console.log(`Threshold: ${threshold}`);
    console.log(`Max results: ${matchCount}`);

    for (const testCase of cases) {
        console.log(`\n===== ${testCase.id} =====`);
        const category = routeRagCategory(
            testCase.query,
            testCase.kind,
        );

        console.log(`Routed category: ${category ?? "none"}`);

        if (!category) {
            console.log("Skipped: no relevant RAG topic detected.");
            continue;
        }
        const embedding = await embedQuery(testCase.query);

        const response = await fetch(
            `${url}/rest/v1/rpc/match_rag_documents`,
            {
                method: "POST",
                headers: {
                    apikey: key,
                    Authorization: `Bearer ${key}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    query_embedding: embedding,
                    match_threshold: threshold,
                    match_count: matchCount,
                    filter_category: category,
                }),
                signal: AbortSignal.timeout(12_000),
                cache: "no-store",
            },
        );

        if (!response.ok) {
            const details = (await response.text()).slice(0, 300);
            throw new Error(
                `RAG_SMOKE_RPC_HTTP_${response.status}: ${details}`,
            );
        }

        const rows = (await response.json()) as MatchRow[];

        if (!Array.isArray(rows)) {
            throw new Error("RAG_SMOKE_INVALID_RESPONSE");
        }

        if (rows.length === 0) {
            console.log("No matching document above threshold.");
            continue;
        }

        for (const row of rows) {
            console.log({
                slug: row.slug,
                category: row.category,
                similarity: Number(row.similarity.toFixed(4)),
                trust_level: row.trust_level,
            });
        }
    }

    console.log("\nRAG retrieval smoke test completed.");
}

main().catch((error: unknown) => {
    const message =
        error instanceof Error ? error.message : "UNKNOWN_ERROR";

    console.error(`[RAG_SMOKE_FAILED] ${message}`);
    process.exitCode = 1;
});
