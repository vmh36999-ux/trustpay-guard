import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import {
  hashTarget,
  hint,
  normalize,
} from "@/lib/rules/account";
import {
  supabaseAdmin,
  isSupabaseConfigured,
} from "@/lib/supabase/admin";
import { SCAM_TYPES } from "@/lib/ai/schema";
import { maskSensitive } from "@/lib/privacy/mask";

const Body = z.object({
  type: z.enum(["account", "phone", "url"]),
  value: z.string().trim().min(3).max(300),
  scam_type: z.enum(SCAM_TYPES).default("other"),
  note: z.string().max(300).optional(),
});

export async function POST(req: Request) {
  // Không cho phép tạo báo cáo nếu thiếu cấu hình server.
  // Đặc biệt không được hash bằng salt rỗng.
  if (
    !isSupabaseConfigured() ||
    !process.env.ACCOUNT_HASH_SALT
  ) {
    console.error("REPORT_SERVICE_NOT_CONFIGURED", {
      supabase: isSupabaseConfigured(),
      accountHashSalt: Boolean(process.env.ACCOUNT_HASH_SALT),
    });

    return NextResponse.json(
      {
        error: "Dịch vụ báo cáo hiện chưa khả dụng.",
      },
      { status: 503 },
    );
  }

  // Xác thực người gửi bằng Supabase Auth.
  let user;

  try {
    user = await getUser(req);
  } catch (error) {
    console.error(
      "REPORT_AUTH_FAILED",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "Không thể xác thực người dùng." },
      { status: 503 },
    );
  }

  if (!user) {
    return NextResponse.json(
      { error: "Cần đăng nhập để báo cáo" },
      { status: 401 },
    );
  }

  // Giới hạn 10 báo cáo mỗi giờ cho từng tài khoản.
  if (!(await rateLimit(`report:${user.id}`, 10, 3600))) {
    return NextResponse.json(
      {
        error: "Bạn báo cáo quá nhiều, thử lại sau.",
      },
      { status: 429 },
    );
  }

  // Kiểm tra dữ liệu đầu vào.
  const parsed = Body.safeParse(
    await req.json().catch(() => null),
  );

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu không hợp lệ" },
      { status: 400 },
    );
  }

  const { type, value, scam_type, note } = parsed.data;

  // Tránh dữ liệu chỉ gồm ký tự bị loại bỏ khi chuẩn hóa.
  if (normalize(type, value).length < 3) {
    return NextResponse.json(
      { error: "Thông tin đối tượng không hợp lệ." },
      { status: 400 },
    );
  }

  // Không lưu số tài khoản hoặc số điện thoại dạng rõ.
  const targetHash = hashTarget(type, value);
  const targetHint = hint(type, value);

  // Che dữ liệu nhạy cảm trong nội dung báo cáo.
  const safeNote = note?.trim()
    ? maskSensitive(note.trim())
    : null;

  try {
    const { error } = await supabaseAdmin()
      .from("reports")
      .insert({
        reporter_id: user.id,
        target_type: type,
        target_hash: targetHash,
        target_hint: targetHint,
        scam_type,
        note: safeNote,
      });

    // Unique constraint ngăn một người báo cáo trùng đối tượng.
    if (error?.code === "23505") {
      return NextResponse.json(
        {
          error: "Bạn đã báo cáo đối tượng này rồi.",
        },
        { status: 409 },
      );
    }

    if (error) {
      console.error("REPORT_INSERT_FAILED", {
        code: error.code,
        message: error.message,
      });

      return NextResponse.json(
        { error: "Không lưu được báo cáo" },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(
      "REPORT_INSERT_UNEXPECTED_ERROR",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "Dịch vụ lưu báo cáo hiện không khả dụng." },
      { status: 503 },
    );
  }
}