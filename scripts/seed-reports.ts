
import { createClient } from "@supabase/supabase-js";
import { hashTarget, hint } from "../lib/rules/account";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("Thiếu cấu hình Supabase server");
}

if (!process.env.ACCOUNT_HASH_SALT) {
    throw new Error("Thiếu ACCOUNT_HASH_SALT");
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
});

// Tài khoản demo dùng domain dành riêng cho kiểm thử.
const DEMO_EMAILS = [
    "trustpay-seed-01@example.test",
    "trustpay-seed-02@example.test",
    "trustpay-seed-03@example.test",
];

const TARGETS = [
    {
        type: "account" as const,
        value: "TPG-DEMO-ACCOUNT-001",
        scamType: "fake_transfer",
        reporters: 3,
    },
    {
        type: "phone" as const,
        value: "0900000001",
        scamType: "impersonation",
        reporters: 2,
    },
];

async function findOrCreateUser(email: string): Promise<string> {
    // Tìm tài khoản đã tồn tại để script có thể chạy lại.
    let page = 1;

    while (true) {
        const { data, error } = await supabase.auth.admin.listUsers({
            page,
            perPage: 100,
        });

        if (error) throw error;

        const existing = data.users.find(
            (user) => user.email?.toLowerCase() === email.toLowerCase(),
        );

        if (existing) return existing.id;

        if (data.users.length < 100) break;
        page++;
    }

    // Tạo tài khoản mới. Trigger database tự tạo profile.
    const { data, error } = await supabase.auth.admin.createUser({
        email,
        email_confirm: true,
        password: `${crypto.randomUUID()}!`,
    });

    if (error) throw error;
    if (!data.user) throw new Error(`Không tạo được user ${email}`);

    return data.user.id;
}

async function seedReport(
    reporterId: string,
    target: (typeof TARGETS)[number],
): Promise<void> {
    const { error } = await supabase.from("reports").upsert(
        {
            reporter_id: reporterId,
            target_type: target.type,
            target_hash: hashTarget(target.type, target.value),
            target_hint: hint(target.type, target.value),
            scam_type: target.scamType,
            note: "Báo cáo dữ liệu mẫu phục vụ kiểm thử P6.",
        },
        {
            onConflict: "reporter_id,target_type,target_hash",
            ignoreDuplicates: true,
        },
    );

    if (error) throw error;
}

async function main() {
    console.log("===== TRUSTPAY GUARD P6 SEED =====");

    const userIds: string[] = [];

    for (const email of DEMO_EMAILS) {
        const id = await findOrCreateUser(email);
        userIds.push(id);
        console.log(`Đã xác nhận tài khoản demo: ${email}`);
    }

    for (const target of TARGETS) {
        for (const reporterId of userIds.slice(0, target.reporters)) {
            await seedReport(reporterId, target);
        }

        console.log(
            `Đã seed ${target.reporters} reporter cho ${target.type}: ${hint(target.type, target.value)}`,
        );
    }

    console.log("===== SEED COMPLETED =====");
}

main().catch((error) => {
    console.error("SEED FAILED:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
