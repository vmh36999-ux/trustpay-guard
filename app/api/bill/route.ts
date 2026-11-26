
import { NextResponse } from "next/server";
import { z } from "zod";

import { rateLimit, clientKey } from "@/lib/ratelimit";
import { sniffImageType } from "@/lib/image";
import { runPipeline } from "@/lib/pipeline";
import { BILL_HINT } from "@/lib/ai/prompts";

import {
  applyBillSignals,
  billSignals,
} from "@/lib/rules/bill";

import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

export const maxDuration = 60;

const Body = z.object({
  imageBase64: z.string().min(100).max(7_000_000),
});

const CHECK_BALANCE =
  "Mở app ngân hàng chính thức kiểm tra số dư và lịch sử giao dịch trước khi giao hàng.";

function ensureBalanceReminder(
  analysis: Analysis,
): Analysis {
  const hasReminder = analysis.actions.some(
    (action) =>
      action.includes("số dư") ||
      action.includes("tiền đã vào"),
  );

  if (hasReminder) {
    return analysis;
  }

  return {
    ...analysis,
    actions: [
      CHECK_BALANCE,
      ...analysis.actions,
    ].slice(0, 5),
  };
}

export async function POST(req: Request) {
  if (!(await rateLimit(clientKey(req, "bill")))) {
    return NextResponse.json(
      {
        error: "Bạn thử quá nhiều lần, vui lòng đợi một chút.",
      },
      { status: 429 },
    );
  }

  const parsed = Body.safeParse(
    await req.json().catch(() => null),
  );

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Cần tải lên ảnh bill" },
      { status: 400 },
    );
  }

  const mediaType = sniffImageType(
    parsed.data.imageBase64,
  );

  if (!mediaType) {
    return NextResponse.json(
      {
        error: "Ảnh không đúng định dạng (JPEG/PNG/WebP)",
      },
      { status: 400 },
    );
  }

  const initialSignals: Signal[] = [];

  const { result, aiFailed } = await runPipeline({
    kind: "bill",
    text: BILL_HINT,
    image: {
      base64: parsed.data.imageBase64,
      mediaType,
    },
    signals: initialSignals,

    // Chạy sau AI/fallback và trước khi lưu database.
    finalizeResult: (pipelineResult) => {
      const anomalies = billSignals(
        pipelineResult.extracted,
      );

      const withAnomalies = applyBillSignals(
        pipelineResult,
        anomalies,
      );

      const finalResult = ensureBalanceReminder(
        withAnomalies,
      );

      return {
        result: finalResult,
        signals: anomalies,
      };
    },
  });

  return NextResponse.json({
    result,
    aiFailed,
  });
}
