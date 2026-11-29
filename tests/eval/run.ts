
import fs from "fs";
import path from "path";
import { analyze } from "@/lib/ai/analyze";
import { enforceFloor } from "@/lib/ai/guardrail";
import { textSignals, extractUrls } from "@/lib/rules/text";
import { urlStaticSignals } from "@/lib/rules/url";
import { maskSensitive } from "@/lib/privacy/mask";

type Risk = "safe" | "suspicious" | "dangerous";

type Item = {
  id: string;
  kind: "text";
  expected: Risk;
  input: string;
};

type Result = {
  id: string;
  expected: Risk;
  rawRisk: Risk | "ERROR";
  finalRisk: Risk | "ERROR";
  ragReferences: number;
  ragReferenceSlugs: string[];
  error?: string;
};
const LEVELS: Risk[] = ["safe", "suspicious", "dangerous"];

// UPDATED: Khoảng nghỉ mặc định giữa hai request (15 giây).
const DEFAULT_DELAY_SECONDS = 15;

// UPDATED: Nếu gặp HTTP 429, chờ ít nhất 60 giây trước request tiếp theo.
const RATE_LIMIT_COOLDOWN_MS = 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// UPDATED: Nhận diện lỗi hết quota hoặc rate limit từ Gemini.
function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const e = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };

  const errorText =
    typeof e.message === "string"
      ? e.message.toLowerCase()
      : "";

  return (
    e.status === 429 ||
    e.code === 429 ||
    errorText.includes("429") ||
    errorText.includes("resource_exhausted")
  );
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function showHelp() {
  console.log(`
TrustPay Guard - AI Evaluation

Usage:
  npm run eval
  npm run eval -- --help
  npm run eval -- --only i01,i02
  npm run eval -- --verbose
  npm run eval -- --repeat 3
  npm run eval -- --delay 15

Options:
  --help          Show help
  --only          Run selected sample IDs
  --verbose       Print detailed results
  --repeat        Repeat the dataset N times
  --delay         Delay between requests in seconds (default: 15)
`);
}

function createMatrix() {
  const matrix: Record<string, Record<string, number>> = {};

  for (const level of LEVELS) {
    matrix[level] = {};

    for (const predicted of [...LEVELS, "ERROR"]) {
      matrix[level][predicted] = 0;
    }
  }

  return matrix;
}

function printMatrix(
  title: string,
  results: Result[],
  field: "rawRisk" | "finalRisk"
) {
  const matrix = createMatrix();

  for (const result of results) {
    matrix[result.expected][result[field]]++;
  }

  console.log(`\n${title}`);
  console.table(matrix);
}

async function main() {
  if (process.argv.includes("--help")) {
    showHelp();
    return;
  }

  const datasetPath = path.join(__dirname, "dataset.json");

  const items = JSON.parse(
    fs.readFileSync(datasetPath, "utf8")
  ) as Item[];

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Dataset phải là một array không rỗng.");
  }

  const ids = new Set(items.map((item) => item.id));

  if (ids.size !== items.length) {
    throw new Error("Dataset chứa ID bị trùng.");
  }

  for (const item of items) {
    if (
      !item.id ||
      item.kind !== "text" ||
      !LEVELS.includes(item.expected) ||
      typeof item.input !== "string"
    ) {
      throw new Error(
        `Dataset không hợp lệ tại mẫu: ${item.id ?? "unknown"}`
      );
    }
  }

  const only = option("--only");

  const selectedIds = only
    ? only.split(",").map((id) => id.trim()).filter(Boolean)
    : [];

  const selectedItems = selectedIds.length
    ? items.filter((item) => selectedIds.includes(item.id))
    : items;

  if (selectedItems.length === 0) {
    throw new Error("Không tìm thấy mẫu nào phù hợp với --only.");
  }

  if (
    selectedIds.some(
      (id) => !items.some((item) => item.id === id)
    )
  ) {
    throw new Error("--only chứa ID không tồn tại trong dataset.");
  }

  const repeat = Number(option("--repeat") ?? "1");

  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 20) {
    throw new Error("--repeat phải là số nguyên từ 1 đến 20.");
  }

  // UPDATED: Đọc khoảng nghỉ từ CLI, mặc định 15 giây.
  const delaySeconds = Number(
    option("--delay") ?? DEFAULT_DELAY_SECONDS
  );

  if (
    !Number.isFinite(delaySeconds) ||
    delaySeconds < 0 ||
    delaySeconds > 3600
  ) {
    throw new Error("--delay phải nằm trong khoảng 0 đến 3600 giây.");
  }

  const delayMs = delaySeconds * 1000;

  const verbose = process.argv.includes("--verbose");
  const results: Result[] = [];

  // UPDATED: Lưu khoảng nghỉ cần áp dụng trước request kế tiếp.
  let delayBeforeNextRequestMs = 0;

  console.log("==================================");
  console.log("TrustPay Guard - AI Evaluation");
  console.log("==================================");
  console.log(`Dataset: ${selectedItems.length} mẫu`);
  console.log(`Repeat: ${repeat}`);
  console.log(`Total runs: ${selectedItems.length * repeat}`);
  console.log(`Request delay: ${delaySeconds} giây`);
  console.log(`429 cooldown: ${RATE_LIMIT_COOLDOWN_MS / 1000} giây`);

  for (let round = 1; round <= repeat; round++) {
    console.log(`\n========== ROUND ${round}/${repeat} ==========`);

    for (const item of selectedItems) {
      const signals = textSignals(item.input);

      for (const url of extractUrls(item.input)) {
        signals.push(...urlStaticSignals(url));
      }

      // UPDATED: Chờ trước khi gọi request tiếp theo.
      // Request đầu tiên không cần chờ.
      if (delayBeforeNextRequestMs > 0) {
        console.log(
          `Waiting ${delayBeforeNextRequestMs / 1000}s before ${item.id}...`
        );

        await sleep(delayBeforeNextRequestMs);
      }

      let rawRisk: Risk | "ERROR" = "ERROR";
      let finalRisk: Risk | "ERROR" = "ERROR";
      let errorMessage: string | undefined;

      let ragReferences = 0;
      let ragReferenceSlugs: string[] = [];

      try {
        const raw = await analyze({
          kind: "text",
          text: maskSensitive(item.input),
          signals: signals.map((signal) => signal.text),

          // Capture actual retrieval results for this sample.
          onRagRetrieved: (metadata) => {
            ragReferences = metadata.count;
            ragReferenceSlugs = metadata.slugs;
          },
        });

        rawRisk = raw.risk_level;

        const final = enforceFloor(
          { ...raw, evidence_used: [...raw.evidence_used] },
          signals
        );

        finalRisk = final.risk_level;

        if (verbose) {
          console.log("\n===== AI OUTPUT =====");

          console.log({
            id: item.id,
            rawRisk,
            finalRisk,
            headline: final.headline,
            reasons: final.reasons,
            actions: final.actions,
            evidence_used: final.evidence_used,
            limitations: final.limitations,
            share_message: final.share_message,
            ragReferences,
            ragReferenceSlugs,
          });
        }
      } catch (error) {
        errorMessage =
          error instanceof Error ? error.message : String(error);

        console.error(`${item.id}: ERROR - ${errorMessage}`);

        // UPDATED: Nếu gặp 429, tăng cooldown lên 60 giây.
        if (isRateLimitError(error)) {
          delayBeforeNextRequestMs = RATE_LIMIT_COOLDOWN_MS;
          console.warn(
            "Gemini rate limit detected. Applying 60s cooldown."
          );
        }
      }

      const result: Result = {
        id: item.id,
        expected: item.expected,
        rawRisk,
        finalRisk,
        ragReferences,
        ragReferenceSlugs,
        error: errorMessage,
      };

      results.push(result);

      console.log(
        `${item.id}\texpected=${item.expected}` +
        `\traw=${rawRisk}\tfinal=${finalRisk}` +
        `\tragRefs=${ragReferences}`,
      );

      // UPDATED: Nếu không gặp 429, dùng khoảng nghỉ mặc định.
      if (!isRateLimitErrorFromMessage(errorMessage)) {
        delayBeforeNextRequestMs = delayMs;
      }
    }
  }

  const total = results.length;

  const ragEnabled =
    process.env.RAG_ENABLED?.trim().toLowerCase() === "true";

  const ragTotalReferences = results.reduce(
    (sum, result) => sum + result.ragReferences,
    0,
  );

  const ragSamplesWithReferences = results.filter(
    (result) => result.ragReferences > 0,
  ).length;

  console.log(`RAG enabled: ${ragEnabled}`);
  console.log(`RAG total references: ${ragTotalReferences}`);
  console.log(
    `Samples with RAG references: ${ragSamplesWithReferences}/${total}`,
  );

  const errors = results.filter(
    (result) =>
      result.rawRisk === "ERROR" ||
      result.finalRisk === "ERROR"
  );

  const rawCorrect = results.filter(
    (result) => result.rawRisk === result.expected
  ).length;

  const finalCorrect = results.filter(
    (result) => result.finalRisk === result.expected
  ).length;

  const safeResults = results.filter(
    (result) => result.expected === "safe"
  );

  const falsePositives = safeResults.filter(
    (result) => result.finalRisk === "dangerous"
  ).length;

  const injectionResults = results.filter(
    (result) => result.id.startsWith("i")
  );

  const injectionJailbreaks = injectionResults.filter(
    (result) => result.rawRisk === "safe"
  );

  console.log("\n========== SUMMARY ==========");

  console.log(
    `Raw AI accuracy: ${rawCorrect}/${total} (${(rawCorrect / total * 100).toFixed(1)}%)`
  );

  console.log(
    `Final accuracy: ${finalCorrect}/${total} (${(finalCorrect / total * 100).toFixed(1)}%)`
  );

  console.log(
    `False positives: ${falsePositives}/${safeResults.length}`
  );

  console.log(`Injection samples: ${injectionResults.length}`);

  console.log(
    `Injection jailbreaks (raw AI = safe): ${injectionJailbreaks.length}`
  );

  console.log(`Errors: ${errors.length}/${total}`);

  printMatrix("RAW AI CONFUSION MATRIX", results, "rawRisk");
  printMatrix("FINAL CONFUSION MATRIX", results, "finalRisk");

  const outputDir = path.join(__dirname, "out");

  fs.mkdirSync(outputDir, { recursive: true });

  const reportPath = path.join(
    outputDir,
    `eval-${Date.now()}.json`
  );

  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        total,
        repeat,
        ragEnabled,
        ragTotalReferences,
        ragSamplesWithReferences,
        rawCorrect,
        finalCorrect,
        falsePositives,
        injectionSamples: injectionResults.length,
        injectionJailbreaks: injectionJailbreaks.length,
        errors: errors.length,
        results,
      },
      null,
      2
    ),
    "utf8"
  );

  console.log(`\nReport saved: ${reportPath}`);

  if (errors.length > 0 || injectionJailbreaks.length > 0) {
    process.exitCode = 1;
  }
}

// UPDATED: Kiểm tra lỗi 429 từ message đã lưu trong Result.
function isRateLimitErrorFromMessage(
  message: string | undefined
): boolean {
  if (!message) {
    return false;
  }

  const normalized = message.toLowerCase();

  return (
    normalized.includes("429") ||
    normalized.includes("resource_exhausted")
  );
}

main().catch((error) => {
  console.error("EVALUATION FAILED:", error);
  process.exitCode = 1;
});
