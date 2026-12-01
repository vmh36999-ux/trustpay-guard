
import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { supabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { maskSensitive } from "@/lib/privacy/mask";
import { rateLimitInfo, clientKey } from "@/lib/ratelimit";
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
  risk_level: z.enum(["safe", "suspicious", "dangerous"]),
  reasons: z.array(z.string().max(300)).max(5).default([]),
  context: ContextSchema.optional(),
});

function safeText(value: string, maxLength: number) {
  return maskSensitive(value.trim()).slice(0, maxLength);
}

export async function POST(req: Request) {
  // Validate input before consuming the rate limit.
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

  // Keep the existing limit: 10 requests per hour per client key.
  const limit = await rateLimitInfo(
    clientKey(req, "family"),
    10,
    3600,
  );

  if (!limit.ok) {
    return NextResponse.json(
      {
        error: "Bạn đã tạo quá nhiều yêu cầu. Vui lòng thử lại sau.",
        retry_after: limit.retryAfter,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfter),
        },
      },
    );
  }

  try {
    const input = parsed.data;

    // Fail clearly when the required Supabase configuration is absent.
    if (!isSupabaseConfigured()) {
      console.error("FAMILY_SUPABASE_NOT_CONFIGURED");

      return NextResponse.json(
        { error: "Dịch vụ xác nhận chưa được cấu hình." },
        { status: 503 },
      );
    }

    // Login is optional.
    const user = await getUser(req).catch(() => null);

    const context = ContextSchema.parse(input.context ?? {});

    // Mask sensitive information before storing it.
    const safeContext = {
      origin: context.origin,
      intended_action: safeText(context.intended_action, 200),
      counterparty: safeText(context.counterparty, 200),
      amount: safeText(context.amount, 50),
      requested_action: safeText(context.requested_action, 300),
      source_channel: context.source_channel,
      message_excerpt: safeText(context.message_excerpt, 600),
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
        context: safeContext,
      })
      .select("token")
      .single();

    if (error || !data) {
      console.error("FAMILY_CREATE_FAILED", {
        code: error?.code ?? "NO_DATA",
        message: error?.message ?? "Supabase returned no data",
        details: error?.details ?? null,
        hint: error?.hint ?? null,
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
    const reason =
      error instanceof Error ? error.message : "UNKNOWN_ERROR";

    console.error("FAMILY_CREATE_UNEXPECTED_ERROR", {
      reason,
    });

    return NextResponse.json(
      {
        error: "Dịch vụ tạo yêu cầu hiện không khả dụng",
      },
      { status: 503 },
    );
  }
}
