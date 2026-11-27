
import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { maskSensitive } from "@/lib/privacy/mask";
import { rateLimit, clientKey } from "@/lib/ratelimit";

type RouteContext = {
  params: {
    token: string;
  };
};

const VerificationMethod = z.enum([
  "official_website",
  "official_phone",
  "official_app",
  "official_email",
  "in_person",
  "other",
]);

const VerificationChecks = z.object({
  checked_official_source: z.boolean(),
  confirmed_request: z.boolean(),
  matched_details: z.boolean(),
});

const Reply = z.object({
  decision: z.enum(["confirmed_safe", "stop"]),
  note: z.string().trim().max(200).optional(),
  verification_method: VerificationMethod.optional(),
  verification_checks: VerificationChecks.optional(),
}).superRefine((value, ctx) => {
  if (value.decision !== "confirmed_safe") return;

  if (!value.verification_method) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["verification_method"],
      message: "Thiếu phương thức xác minh",
    });
  }

  const checks = value.verification_checks;

  if (
    !checks ||
    !checks.checked_official_source ||
    !checks.confirmed_request ||
    !checks.matched_details
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["verification_checks"],
      message: "Chưa hoàn tất checklist xác minh",
    });
  }
});

type FamilyRow = {
  summary: string;
  risk_level: string;
  reasons: string[];
  status: "pending" | "confirmed_safe" | "stop";
  responder_note: string | null;
  expires_at: string;
  context?: Record<string, unknown>;
  verification_method?: string | null;
  verification_checks?: Record<string, boolean>;
  responded_at?: string | null;
};

function validToken(token: string) {
  return /^[A-Za-z0-9_-]{20,64}$/.test(token);
}

function safeText(value: string, maxLength: number) {
  return maskSensitive(value.trim()).slice(0, maxLength);
}

async function loadRequest(token: string) {
  return supabaseAdmin()
    .from("family_requests")
    .select(
      [
        "summary",
        "risk_level",
        "reasons",
        "status",
        "responder_note",
        "expires_at",
        "context",
        "verification_method",
        "verification_checks",
        "responded_at",
      ].join(","),
    )
    .eq("token", token)
    .maybeSingle();
}

function expired(row: FamilyRow) {
  return new Date(row.expires_at).getTime() <= Date.now();
}

export async function GET(
  req: Request,
  { params }: RouteContext,
) {
  if (!(await rateLimit(clientKey(req, "family-get"), 60, 60))) {
    return NextResponse.json(
      { error: "Thử quá nhiều lần" },
      { status: 429 },
    );
  }

  if (!validToken(params.token)) {
    return NextResponse.json(
      { error: "Không tìm thấy yêu cầu" },
      { status: 404 },
    );
  }

  try {
    const { data, error } = await loadRequest(params.token);

    if (error) {
      console.error("FAMILY_GET_FAILED", {
        code: error.code,
        message: error.message,
      });

      return NextResponse.json(
        { error: "Không thể tải yêu cầu" },
        { status: 500 },
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Không tìm thấy yêu cầu" },
        { status: 404 },
      );
    }

    const row = data as unknown as FamilyRow;

    if (expired(row)) {
      return NextResponse.json(
        { error: "Yêu cầu đã hết hạn" },
        { status: 410 },
      );
    }

    return NextResponse.json(row, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(
      "FAMILY_GET_UNEXPECTED_ERROR",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "Dịch vụ hiện không khả dụng" },
      { status: 503 },
    );
  }
}

export async function POST(
  req: Request,
  { params }: RouteContext,
) {
  if (!(await rateLimit(clientKey(req, "family-post"), 20, 3600))) {
    return NextResponse.json(
      { error: "Thử quá nhiều lần" },
      { status: 429 },
    );
  }

  if (!validToken(params.token)) {
    return NextResponse.json(
      { error: "Không tìm thấy yêu cầu" },
      { status: 404 },
    );
  }

  const parsed = Reply.safeParse(
    await req.json().catch(() => null),
  );

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu phản hồi không hợp lệ" },
      { status: 400 },
    );
  }

  try {
    const { data: current, error: loadError } =
      await loadRequest(params.token);

    if (loadError) {
      console.error("FAMILY_REPLY_LOAD_FAILED", {
        code: loadError.code,
        message: loadError.message,
      });

      return NextResponse.json(
        { error: "Không thể tải yêu cầu" },
        { status: 500 },
      );
    }

    if (!current) {
      return NextResponse.json(
        { error: "Không tìm thấy yêu cầu" },
        { status: 404 },
      );
    }

    const row = current as unknown as FamilyRow;

    if (expired(row)) {
      return NextResponse.json(
        { error: "Yêu cầu đã hết hạn" },
        { status: 410 },
      );
    }

    if (row.status !== "pending") {
      return NextResponse.json(
        { error: "Yêu cầu đã được phản hồi" },
        { status: 409 },
      );
    }

    const input = parsed.data;
    const respondedAt = new Date().toISOString();

    const updateData = {
      status: input.decision,
      responder_note: input.note
        ? safeText(input.note, 200)
        : null,
      verification_method:
        input.decision === "confirmed_safe"
          ? input.verification_method
          : null,
      verification_checks:
        input.decision === "confirmed_safe"
          ? input.verification_checks
          : {},
      responded_at: respondedAt,
    };

    const { data: updated, error: updateError } =
      await supabaseAdmin()
        .from("family_requests")
        .update(updateData)
        .eq("token", params.token)
        .eq("status", "pending")
        .gt("expires_at", respondedAt)
        .select("token")
        .maybeSingle();

    if (updateError) {
      console.error("FAMILY_REPLY_UPDATE_FAILED", {
        code: updateError.code,
        message: updateError.message,
      });

      return NextResponse.json(
        { error: "Không thể lưu phản hồi" },
        { status: 500 },
      );
    }

    if (!updated) {
      const { data: latest, error: latestError } =
        await loadRequest(params.token);

      if (latestError) {
        return NextResponse.json(
          { error: "Không thể kiểm tra trạng thái yêu cầu" },
          { status: 500 },
        );
      }

      if (!latest) {
        return NextResponse.json(
          { error: "Không tìm thấy yêu cầu" },
          { status: 404 },
        );
      }

      if (expired(latest as unknown as FamilyRow)) {
        return NextResponse.json(
          { error: "Yêu cầu đã hết hạn" },
          { status: 410 },
        );
      }

      return NextResponse.json(
        { error: "Yêu cầu đã được phản hồi" },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(
      "FAMILY_REPLY_UNEXPECTED_ERROR",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "Dịch vụ phản hồi hiện không khả dụng" },
      { status: 503 },
    );
  }
}
