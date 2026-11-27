
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

const DEMO_MARKER = "DEMO_SEED_P8";
const MAX_ROWS = 10_000;

type ScanRow = {
    scam_type: string | null;
    risk_level: "safe" | "suspicious" | "dangerous";
    created_at: string;
    signals: unknown;
};

type DailyStats = {
    day: string;
    total: number;
    safe: number;
    suspicious: number;
    dangerous: number;
};

function json(
    body: unknown,
    status = 200,
) {
    return NextResponse.json(body, {
        status,
        headers: {
            "Cache-Control": "no-store",
        },
    });
}

function isDemoScan(signals: unknown): boolean {
    return (
        Array.isArray(signals) &&
        signals.includes(DEMO_MARKER)
    );
}

function dateKey(date: Date): string {
    return date.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
    // 1. Kiểm tra đăng nhập.
    const user = await getUser(req).catch(() => null);

    if (!user) {
        return json(
            {
                error: "Vui lòng đăng nhập để truy cập Dashboard.",
            },
            401,
        );
    }

    // 2. Chỉ Admin được xem thống kê.
    if (user.role !== "admin") {
        return json(
            {
                error: "Bạn không có quyền truy cập Dashboard quản trị.",
            },
            403,
        );
    }

    // 3. Chỉ chấp nhận days=7 hoặc days=30.
    const url = new URL(req.url);
    const rawDays = url.searchParams.get("days");

    let days: 7 | 30 = 30;

    if (rawDays !== null) {
        if (rawDays === "7") {
            days = 7;
        } else if (rawDays === "30") {
            days = 30;
        } else {
            return json(
                {
                    error: "Khoảng thời gian không hợp lệ. Chỉ hỗ trợ 7 hoặc 30 ngày.",
                },
                400,
            );
        }
    }

    try {
        const now = new Date();

        // Lấy đủ các ngày lịch, tính cả ngày hiện tại theo UTC.
        const start = new Date(now);
        start.setUTCHours(0, 0, 0, 0);
        start.setUTCDate(start.getUTCDate() - (days - 1));

        const { data, error } = await supabaseAdmin()
            .from("scans")
            .select(
                "scam_type,risk_level,created_at,signals",
            )
            .gte("created_at", start.toISOString())
            .lte("created_at", now.toISOString())
            .order("created_at", {
                ascending: true,
            })
            .limit(MAX_ROWS);

        if (error) {
            console.error("ADMIN_STATS_QUERY_FAILED", {
                code: error.code,
                message: error.message,
            });

            return json(
                {
                    error: "Không thể tải dữ liệu thống kê.",
                },
                500,
            );
        }

        const rows = (data ?? []) as ScanRow[];

        // 4. Khởi tạo đủ ngày, kể cả ngày không có lượt quét.
        const byDay: Record<string, DailyStats> = {};

        for (let index = 0; index < days; index++) {
            const date = new Date(start);
            date.setUTCDate(start.getUTCDate() + index);

            const key = dateKey(date);

            byDay[key] = {
                day: key,
                total: 0,
                safe: 0,
                suspicious: 0,
                dangerous: 0,
            };
        }

        // 5. Tổng hợp KPI, biểu đồ và dữ liệu demo.
        let safe = 0;
        let suspicious = 0;
        let dangerous = 0;
        let demoCount = 0;

        const byType: Record<string, number> = {};

        for (const row of rows) {
            if (isDemoScan(row.signals)) {
                demoCount++;
            }

            if (row.risk_level === "safe") {
                safe++;
            } else if (row.risk_level === "suspicious") {
                suspicious++;
            } else if (row.risk_level === "dangerous") {
                dangerous++;
            }

            const key = dateKey(new Date(row.created_at));
            const daily = byDay[key];

            if (daily) {
                daily.total++;
                daily[row.risk_level]++;
            }

            if (
                row.scam_type &&
                row.scam_type !== "none"
            ) {
                byType[row.scam_type] =
                    (byType[row.scam_type] ?? 0) + 1;
            }
        }

        // 6. Trả thống kê tổng hợp, không trả dữ liệu nhạy cảm.
        return json({
            days,
            total: rows.length,
            safe,
            suspicious,
            dangerous,
            demoCount,
            hasDemoData: demoCount > 0,

            byDay: Object.values(byDay),

            byType: Object.entries(byType)
                .map(([type, count]) => ({
                    type,
                    count,
                }))
                .sort((a, b) => b.count - a.count),

            // true khi truy vấn chạm giới hạn 10.000 bản ghi.
            truncated: rows.length === MAX_ROWS,
        });
    } catch (error) {
        console.error(
            "ADMIN_STATS_UNEXPECTED_ERROR",
            error instanceof Error
                ? error.message
                : "Unknown error",
        );

        return json(
            {
                error: "Dịch vụ thống kê hiện không khả dụng.",
            },
            503,
        );
    }
}
