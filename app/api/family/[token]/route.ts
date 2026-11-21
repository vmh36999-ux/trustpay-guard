import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { rateLimit, clientKey } from "@/lib/ratelimit";

type Ctx = { params: { token: string } };

async function load(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const { data } = await supabaseAdmin()
    .from("family_requests")
    .select("summary,risk_level,reasons,status,responder_note,expires_at")
    .eq("token", token)
    .maybeSingle();
  return data;
}

export async function GET(req: Request, { params }: Ctx) {
  if (!(await rateLimit(clientKey(req, "family-get"), 60, 60)))
    return NextResponse.json({ error: "Thử quá nhiều lần" }, { status: 429 });
  const row = await load(params.token);
  if (!row) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  if (new Date(row.expires_at) < new Date()) return NextResponse.json({ error: "Yêu cầu đã hết hạn" }, { status: 410 });
  return NextResponse.json(row);
}

const Reply = z.object({
  decision: z.enum(["confirmed_safe", "stop"]),
  note: z.string().max(200).optional(),
});

export async function POST(req: Request, { params }: Ctx) {
  if (!(await rateLimit(clientKey(req, "family-post"), 20, 3600)))
    return NextResponse.json({ error: "Thử quá nhiều lần" }, { status: 429 });
  const parsed = Reply.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });

  const row = await load(params.token);
  if (!row) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  if (new Date(row.expires_at) < new Date()) return NextResponse.json({ error: "Yêu cầu đã hết hạn" }, { status: 410 });
  if (row.status !== "pending") return NextResponse.json({ error: "Yêu cầu đã được phản hồi" }, { status: 409 });

  const { error } = await supabaseAdmin()
    .from("family_requests")
    .update({ status: parsed.data.decision, responder_note: parsed.data.note ?? null, responded_at: new Date().toISOString() })
    .eq("token", params.token)
    .eq("status", "pending");
  if (error) return NextResponse.json({ error: "Không lưu được phản hồi" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
