
import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { maskSensitive } from "@/lib/privacy/mask";
import { rateLimit, clientKey } from "@/lib/ratelimit";
import { getUser } from "@/lib/auth";

const SourceChannel = z.enum([
  "zalo",
  "phone",
  "sms",
  "email",
  "social",
  "website",
  "other",
]);

const ContextSchema = z.object({
  origin: z.enum(["manual", "scan"]).default("manual"),
  intended_action: z.string().max(200).default(""),
  counterparty: z.string().max(200).default(""),
  amount: z.string().max(50).default(""),
  requested_action: z.string().max(300).default(""),
  source_channel: SourceChannel.default("other"),
  message_excerpt: z.string().max(600).default(""),
});

const Body = z.object({
  summary: z.string().trim().min(1).max(600),
  risk_level: z.enum([
    "safe",
    "suspicious",
    "dangerous",
  ]),
  reasons: z.array(z.string().max(300)).max(5).default([]),
  context: ContextSchema.optional(),
});

function safeText(value: string, maxLength: number) {
  return maskSensitive(value.trim()).slice(0, maxLength);
}

export async function POST(req: Request) {
  // Giới hạn số lần tạo yêu cầu theo IP.
  if (!(await rateLimit(clientKey(req, "family"), 10, 3600))) {
    return NextResponse.json(
      { error: "Thử quá nhiều lần. Vui lòng thử lại sau." },
      { status: 429 },
    );
  }

  // Kiểm tra dữ liệu đầu vào.
  const parsed = Body.safeParse(
    await req.json().catch(() => null),
  );

  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Dữ liệu không hợp lệ",
      },
      { status: 400 },
    );
  }

  try {
    const input = parsed.data;

    // Đăng nhập là tùy chọn.
    const user = await getUser(req).catch(() => null);

    // ContextSchema cung cấp giá trị mặc định cho các trường còn thiếu.
    const context = ContextSchema.parse(input.context ?? {});

    // Che dữ liệu nhạy cảm trước khi lưu database.
    const safeContext = {
      origin: context.origin,
      intended_action: safeText(
        context.intended_action,
        200,
      ),
      counterparty: safeText(
        context.counterparty,
        200,
      ),
      amount: safeText(
        context.amount,
        50,
      ),
      requested_action: safeText(
        context.requested_action,
        300,
      ),
      source_channel: context.source_channel,
      message_excerpt: safeText(
        context.message_excerpt,
        600,
      ),
    };

    const token = crypto.randomBytes(24).toString("base64url");

    const { data, error } = await supabaseAdmin()
      .from("family_requests")
      .insert({
        token,
        requester_id: user?.id ?? null,
        summary: safeText(input.summary, 300),
        risk_level: input.risk_level,
        reasons: input.reasons.map((reason) =>
          safeText(reason, 300),
        ),

        // QUAN TRỌNG:
        // Lưu context để người thân có thể xem đầy đủ tình huống.
        context: safeContext,
      })
      .select("token")
      .single();

    if (error || !data) {
      console.error("FAMILY_CREATE_FAILED", {
        code: error?.code,
        message: error?.message,
      });

      return NextResponse.json(
        { error: "Không tạo được yêu cầu" },
        { status: 500 },
      );
    }

    const base = (
      process.env.APP_BASE_URL?.trim() ||
      new URL(req.url).origin
    ).replace(/\/+$/, "");

    return NextResponse.json({
      token: data.token,
      link: `${base}/family/${encodeURIComponent(data.token)}`,
    });
  } catch (error) {
    console.error(
      "FAMILY_CREATE_UNEXPECTED_ERROR",
      error instanceof Error
        ? error.message
        : "Unknown error",
    );

    return NextResponse.json(
      {
        error: "Dịch vụ tạo yêu cầu hiện không khả dụng",
      },
      { status: 503 },
    );
  }
}
