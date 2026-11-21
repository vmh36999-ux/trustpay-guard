import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { maskSensitive } from "@/lib/privacy/mask";
import { rateLimit, clientKey } from "@/lib/ratelimit";
import { getUser } from "@/lib/auth";

const Body = z.object({
  summary: z.string().min(1).max(600),
  risk_level: z.enum(["safe", "suspicious", "dangerous"]),
  reasons: z.array(z.string()).max(5).default([]),
});

export async function POST(req: Request) {
  if (!(await rateLimit(clientKey(req, "family"), 10, 3600)))
    return NextResponse.json({ error: "Thử quá nhiều lần" }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });

  const user = await getUser(req).catch(() => null); // đăng nhập là tùy chọn
  const token = crypto.randomBytes(24).toString("base64url");
  const { data, error } = await supabaseAdmin()
    .from("family_requests")
    .insert({
      token,
      requester_id: user?.id ?? null,
      summary: maskSensitive(parsed.data.summary).slice(0, 300),
      risk_level: parsed.data.risk_level,
      reasons: parsed.data.reasons,
    })
    .select("token")
    .single();
  if (error || !data) return NextResponse.json({ error: "Không tạo được yêu cầu" }, { status: 500 });

  const base = process.env.APP_BASE_URL ?? "";
  return NextResponse.json({ token: data.token, link: `${base}/family/${data.token}` });
}
