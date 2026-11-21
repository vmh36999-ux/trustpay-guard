import { NextResponse } from "next/server";
import { z } from "zod";
import { maskSensitive } from "@/lib/privacy/mask";
import { textSignals, extractUrls } from "@/lib/rules/text";
import { urlSignals } from "@/lib/rules/url";
import { rateLimit, clientKey } from "@/lib/ratelimit";
import { sniffImageType } from "@/lib/image";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 30;

const Body = z
  .object({
    text: z.string().max(4000).optional(),
    imageBase64: z.string().max(7_000_000).optional(),
  })
  .refine((b) => b.text || b.imageBase64, "Cần văn bản hoặc ảnh");

export async function POST(req: Request) {
  if (!(await rateLimit(clientKey(req, "scan"))))
    return NextResponse.json({ error: "Bạn thử quá nhiều lần, vui lòng đợi một chút." }, { status: 429 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  const { text, imageBase64 } = parsed.data;

  let image;
  if (imageBase64) {
    const mediaType = sniffImageType(imageBase64);
    if (!mediaType) return NextResponse.json({ error: "Ảnh không đúng định dạng (JPEG/PNG/WebP)" }, { status: 400 });
    image = { base64: imageBase64, mediaType };
  }

  const signals = text ? textSignals(text) : [];
  for (const u of extractUrls(text ?? "").slice(0, 3)) signals.push(...(await urlSignals(u)));

  const { result, aiFailed } = await runPipeline({
    kind: "text",
    text: text ? maskSensitive(text) : undefined,
    image,
    signals,
  });
  return NextResponse.json({ result, aiFailed });
}
