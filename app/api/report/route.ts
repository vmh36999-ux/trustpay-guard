import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { hashTarget, hint } from "@/lib/rules/account";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SCAM_TYPES } from "@/lib/ai/schema";
import { maskSensitive } from "@/lib/privacy/mask";

const Body = z.object({
  type: z.enum(["account", "phone", "url"]),
  value: z.string().min(3).max(300),
  scam_type: z.enum(SCAM_TYPES).default("other"),
  note: z.string().max(300).optional(),
});

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: "Cần đăng nhập để báo cáo" }, { status: 401 });
  if (!(await rateLimit(`report:${user.id}`, 10, 3600)))
    return NextResponse.json({ error: "Bạn báo cáo quá nhiều, thử lại sau." }, { status: 429 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  const { type, value, scam_type, note } = parsed.data;

  const { error } = await supabaseAdmin().from("reports").insert({
    reporter_id: user.id,
    target_type: type,
    target_hash: hashTarget(type, value),
    target_hint: hint(type, value),
    scam_type,
    note: note ? maskSensitive(note) : null,
  });
  if (error?.code === "23505")
    return NextResponse.json({ error: "Bạn đã báo cáo đối tượng này rồi." }, { status: 409 });
  if (error) return NextResponse.json({ error: "Không lưu được báo cáo" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
