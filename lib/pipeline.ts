import { analyze, type ImageInput } from "@/lib/ai/analyze";
import { enforceFloor } from "@/lib/ai/guardrail";
import { fallbackFromRules } from "@/lib/ai/fallback";
import { saveScan } from "@/lib/scans";
import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

export async function runPipeline(p: {
  kind: "text" | "url" | "bill" | "account";
  text?: string;          // đã che dữ liệu nhạy cảm
  image?: ImageInput;
  signals: Signal[];
  userId?: string | null;
}): Promise<{ result: Analysis; aiFailed: boolean }> {
  let result: Analysis;
  let aiFailed = false;
  try {
    result = await analyze({
      kind: p.kind,
      text: p.text,
      image: p.image,
      signals: p.signals.map((s) => s.text),
    });
    result = enforceFloor(result, p.signals);
  } catch (e) {
    console.error("AI_FAILED", (e as Error).message); // không log nội dung người dùng
    result = fallbackFromRules(p.signals);
    aiFailed = true;
  }
  await saveScan({ kind: p.kind, result, signals: p.signals.map((s) => s.text), userId: p.userId });
  return { result, aiFailed };
}
