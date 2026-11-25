import { NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, clientKey } from "@/lib/ratelimit";
import { sniffImageType } from "@/lib/image";
import { runPipeline } from "@/lib/pipeline";
import { BILL_HINT } from "@/lib/ai/prompts";
import type { Signal } from "@/lib/rules/text";

export const maxDuration = 60;

const Body = z.object({ imageBase64: z.string().min(100).max(7_000_000) });

const CHECK_BALANCE = "Mở app ngân hàng của bạn kiểm tra tiền đã vào tài khoản hay chưa trước khi giao hàng.";

export async function POST(req: Request) {
  if (!(await rateLimit(clientKey(req, "bill"))))
    return NextResponse.json({ error: "Bạn thử quá nhiều lần, vui lòng đợi một chút." }, { status: 429 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Cần tải lên ảnh bill" }, { status: 400 });
  const mediaType = sniffImageType(parsed.data.imageBase64);
  if (!mediaType) return NextResponse.json({ error: "Ảnh không đúng định dạng (JPEG/PNG/WebP)" }, { status: 400 });

  // TODO(P5): thêm hard signal sau khi có `extracted` (thiếu mã GD, giờ ở tương lai, định dạng số tiền lạ...)
  const signals: Signal[] = [];
  const { result, aiFailed } = await runPipeline({
    kind: "bill",
    text: BILL_HINT,
    image: { base64: parsed.data.imageBase64, mediaType },
    signals,
  });

  // Luôn nhắc kiểm tra số dư thật: đây mới là biện pháp kiểm chứng đáng tin.
  if (!result.actions.some((a) => a.includes("số dư") || a.includes("tiền đã vào")))
    result.actions = [CHECK_BALANCE, ...result.actions].slice(0, 5);

  return NextResponse.json({ result, aiFailed });
}
