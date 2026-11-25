import { NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, clientKey } from "@/lib/ratelimit";
import { hashTarget, hint, reportSignals } from "@/lib/rules/account";
import { urlSignals } from "@/lib/rules/url";
import { supabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 30;

const Body = z.object({
  type: z.enum(["account", "phone", "url"]),
  value: z.string().min(3).max(300),
});

export async function POST(req: Request) {
  if (!(await rateLimit(clientKey(req, "lookup"))))
    return NextResponse.json({ error: "Bạn thử quá nhiều lần, vui lòng đợi một chút." }, { status: 429 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  const { type, value } = parsed.data;

  const h = hashTarget(type, value);
  let reporters = 0;
  let lastReported: string | null = null;

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabaseAdmin()
        .from("v_report_counts")
        .select("reporters,last_reported")
        .eq("target_type", type)
        .eq("target_hash", h)
        .maybeSingle();

      if (error) {
        console.error("LOOKUP_REPORT_QUERY_FAILED", {
          code: error.code,
          message: error.message,
        });

        return NextResponse.json(
          {
            error: "Không thể tra cứu dữ liệu báo cáo cộng đồng. Vui lòng thử lại.",
          },
          { status: 503 }
        );
      }

      reporters = Number(data?.reporters ?? 0);
      lastReported = data?.last_reported ?? null;
    } catch (error) {
      console.error(
        "LOOKUP_REPORT_QUERY_UNEXPECTED_ERROR",
        error instanceof Error ? error.message : "Unknown error"
      );

      return NextResponse.json(
        {
          error: "Dịch vụ tra cứu hiện không khả dụng. Vui lòng thử lại.",
        },
        { status: 503 }
      );
    }
  }
  const signals = [...reportSignals(reporters), ...(type === "url" ? await urlSignals(value) : [])];
  // Không gửi số đầy đủ lên AI, chỉ gửi dạng che.
  const { result, aiFailed } = await runPipeline({
    kind: "account",
    text: `Loại đối tượng: ${type}. Giá trị (đã che): ${hint(type, value)}. Số người báo cáo: ${reporters}.`,
    signals,
  });
  return NextResponse.json({ result, aiFailed, reporters, lastReported });
}
