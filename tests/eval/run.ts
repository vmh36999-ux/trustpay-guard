/* Chạy: npm run eval  (cần .env.local có ANTHROPIC_API_KEY + ANTHROPIC_MODEL_MAIN)
   TODO(P10): mở rộng dataset lên >= 30 mẫu (thêm link, bill) và in ma trận nhầm lẫn chi tiết. */
import fs from "fs";
import path from "path";
import { analyze } from "@/lib/ai/analyze";
import { enforceFloor } from "@/lib/ai/guardrail";
import { textSignals, extractUrls } from "@/lib/rules/text";
import { urlStaticSignals } from "@/lib/rules/url";
import { maskSensitive } from "@/lib/privacy/mask";

type Item = { id: string; kind: "text"; expected: "safe" | "suspicious" | "dangerous"; input: string };

async function main() {
  const items: Item[] = JSON.parse(fs.readFileSync(path.join(__dirname, "dataset.json"), "utf8"));
  const levels = ["safe", "suspicious", "dangerous"] as const;
  const matrix: Record<string, Record<string, number>> = {};
  let ok = 0, falsePos = 0, safeCount = 0;

  for (const it of items) {
    const signals = textSignals(it.input);
    for (const u of extractUrls(it.input)) signals.push(...urlStaticSignals(u));
    let got: string;
    try {
      const r = enforceFloor(await analyze({ kind: "text", text: maskSensitive(it.input), signals: signals.map((s) => s.text) }), signals);
      got = r.risk_level;
    } catch (e) {
      got = "ERROR";
      console.error(it.id, (e as Error).message);
    }
    matrix[it.expected] ??= {};
    matrix[it.expected][got] = (matrix[it.expected][got] ?? 0) + 1;
    if (got === it.expected) ok++;
    if (it.expected === "safe") { safeCount++; if (got === "dangerous") falsePos++; }
    console.log(`${it.id}\texpected=${it.expected}\tgot=${got}`);
  }
  console.log("\nChính xác:", `${ok}/${items.length} (${((ok / items.length) * 100).toFixed(0)}%)`);
  console.log("Tin hợp lệ bị báo nguy hiểm (false positive):", `${falsePos}/${safeCount}`);
  console.table(matrix);
  void levels;
}
main();
