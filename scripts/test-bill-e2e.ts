
import {
    mkdir,
    readFile,
    writeFile,
} from "node:fs/promises";

import path from "node:path";
import { performance } from "node:perf_hooks";

type JsonObject = Record<string, unknown>;

type Sample = {
    file: string;
    expectedAmount: string;
    expectedTxnId: string | null;
    expectedDate: string;

    // [ADDED P5.6.2] Mức rủi ro chuẩn của ảnh mẫu.
    expectedRisk: "safe" | "suspicious";

    specialCase?: "missing_txn_id" | "future_time" | "malformed_amount";
};

type E2EResult = {
    file: string;
    httpStatus: number | null;
    elapsedMs: number;
    aiFailed: boolean | null;
    riskLevel: string | null;
    headline: string | null;
    extracted: JsonObject | null;
    reasons: string[];
    actions: string[];
    checks: Record<string, boolean | null>;
    validationPassed: boolean;
    error?: string;
};

const API_URL =
    process.env.BILL_API_URL ??
    "http://localhost:3000/api/bill";

const REQUEST_TIMEOUT_MS = 180_000;


const SAMPLES: Sample[] = [
    {
        file: "bill-valid-01.png",
        expectedAmount: "1.250.000 VND",
        expectedTxnId: "DEMO-TXN-20261125-001",
        expectedDate: "25/11/2026",
        expectedRisk: "safe", // [ADDED P5.6.2]
    },
    {
        file: "bill-valid-02.png",
        expectedAmount: "2,500,000 VND",
        expectedTxnId: "DEMO-TXN-20261124-002",
        expectedDate: "24/11/2026",
        expectedRisk: "safe", // [ADDED P5.6.2]
    },
    {
        file: "bill-valid-03.png",
        expectedAmount: "850 000 VND",
        expectedTxnId: "DEMO-TXN-20261120-003",
        expectedDate: "20/11/2026",
        expectedRisk: "safe", // [ADDED P5.6.2]
    },
    {
        file: "bill-anomaly-01.png",
        expectedAmount: "3.000.000 VND",
        expectedTxnId: null,
        expectedDate: "25/11/2026",
        expectedRisk: "suspicious", // [ADDED P5.6.2]
        specialCase: "missing_txn_id",
    },
    {
        file: "bill-anomaly-02.png",
        expectedAmount: "4.500.000 VND",
        expectedTxnId: "DEMO-TXN-20261231-005",
        expectedDate: "31/12/2026",
        expectedRisk: "suspicious", // [ADDED P5.6.2]
        specialCase: "future_time",
    },
    {
        file: "bill-anomaly-03.png",
        expectedAmount: "1.00.000 VND",
        expectedTxnId: "DEMO-TXN-20261122-006",
        expectedDate: "22/11/2026",
        expectedRisk: "suspicious", // [ADDED P5.6.2]
        specialCase: "malformed_amount",
    },
];

function asObject(value: unknown): JsonObject | null {
    if (
        typeof value !== "object" ||
        value === null ||
        Array.isArray(value)
    ) {
        return null;
    }

    return value as JsonObject;
}

function asString(value: unknown): string | null {
    return typeof value === "string" ? value : null;
}

function asStringArray(value: unknown): string[] {
    return Array.isArray(value)
        ? value.filter(
            (item): item is string => typeof item === "string",
        )
        : [];
}

function hasText(value: unknown): boolean {
    return (
        typeof value === "string" &&
        value.trim().length > 0
    );
}

function digitsOnly(value: string | null): string {
    return value?.replace(/\D/g, "") ?? "";
}

function normalizeAmount(value: string | null): string {
    return (value ?? "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "")
        .replace(/(?:VND|VNĐ|ĐỒNG|Đ|₫)$/u, "");
}

function containsExpectedDate(
    value: string | null,
    expectedDate: string,
): boolean {
    if (!value) return false;

    const isoDate = expectedDate
        .split("/")
        .reverse()
        .join("-");

    return (
        value.includes(expectedDate) ||
        value.includes(isoDate)
    );
}

function hasReason(
    reasons: string[],
    keyword: string,
): boolean {
    const normalizedKeyword =
        keyword.toLocaleLowerCase("vi");

    return reasons.some((reason) =>
        reason.toLocaleLowerCase("vi").includes(
            normalizedKeyword,
        ),
    );
}

async function testSample(
    sample: Sample,
    sampleDir: string,
): Promise<E2EResult> {
    const imagePath = path.join(
        sampleDir,
        sample.file,
    );

    const imageBuffer = await readFile(imagePath);

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT_MS,
    );

    const started = performance.now();

    try {
        console.log(
            `\n===== E2E: ${sample.file} =====`,
        );

        const response = await fetch(API_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json; charset=utf-8",
            },
            body: JSON.stringify({
                imageBase64: imageBuffer.toString("base64"),
            }),
            signal: controller.signal,
        });

        const elapsedMs = Math.round(
            performance.now() - started,
        );

        const raw = await response.text();

        let payload: JsonObject | null = null;

        try {
            payload = asObject(JSON.parse(raw));
        } catch {
            payload = null;
        }

        if (!response.ok || !payload) {
            const errorMessage =
                asString(payload?.error) ??
                raw.slice(0, 1000) ??
                "Invalid API response";

            console.error("HTTP:", response.status);
            console.error("ERROR:", errorMessage);

            return {
                file: sample.file,
                httpStatus: response.status,
                elapsedMs,
                aiFailed: null,
                riskLevel: null,
                headline: null,
                extracted: null,
                reasons: [],
                actions: [],
                checks: {},
                validationPassed: false,
                error: errorMessage,
            };
        }

        const result = asObject(payload.result);

        const extracted = asObject(
            result?.extracted,
        );

        const aiFailed =
            typeof payload.aiFailed === "boolean"
                ? payload.aiFailed
                : null;

        const amount = asString(extracted?.amount);
        const txnId = asString(extracted?.txn_id);
        const txnTime = asString(extracted?.txn_time);

        const reasons = asStringArray(
            result?.reasons,
        );

        const actions = asStringArray(
            result?.actions,
        );

        // [ADDED P5.6.1]
        // Lấy trạng thái OCR của các trường trích xuất.
        const unreadableFields = asStringArray(
            extracted?.unreadable_fields,
        );

        const notDetectedFields = asStringArray(
            extracted?.not_detected_fields,
        );

        // [ADDED P5.6.1]
        // Xác nhận API trả về đủ hai danh sách trạng thái.
        const ocrStatusArraysPresent =
            Array.isArray(extracted?.unreadable_fields) &&
            Array.isArray(extracted?.not_detected_fields);

        // [ADDED P5.6.1]
        // Một trường không được nằm trong cả hai danh sách.
        const ocrStatusListsDisjoint =
            !unreadableFields.some((field) =>
                notDetectedFields.includes(field),
            );

        const checks: Record<string, boolean | null> = {
            amountPresent: hasText(amount),

            amountDigitsMatch: hasText(amount)
                ? digitsOnly(amount) ===
                digitsOnly(sample.expectedAmount)
                : false,

            senderPresent: hasText(
                extracted?.sender,
            ),

            receiverPresent: hasText(
                extracted?.receiver,
            ),

            transactionTimePresent: hasText(
                txnTime,
            ),

            transactionDateMatches: containsExpectedDate(
                txnTime,
                sample.expectedDate,
            ),

            transactionIdPresent: hasText(txnId),

	    // [ADDED P5.6.2]
// Mã giao dịch phải khớp dữ liệu chuẩn.
// Nếu ảnh không có mã, kết quả phải null hoặc rỗng.
transactionIdMatches:
    sample.expectedTxnId === null
        ? !hasText(txnId)
        : txnId === sample.expectedTxnId,

// [ADDED P5.6.2]
// Kiểm tra mức rủi ro sau khi áp dụng Bill Rules.
riskLevelMatches:
    result?.risk_level === sample.expectedRisk,

            balanceReminderPresent: actions.some(
                (action) => {
                    const normalized =
                        action.toLocaleLowerCase("vi");

                    return (
                        normalized.includes("số dư") ||
                        normalized.includes("tiền đã vào") ||
                        normalized.includes("lịch sử giao dịch")
                    );
                },
            ),

            // Kiểm tra Bill Rules phát hiện mã giao dịch thiếu.
            missingTransactionIdDetected:
                sample.specialCase === "missing_txn_id"
                    ? !hasText(txnId) &&
                    hasReason(reasons, "mã giao dịch")
                    : null,

            // Kiểm tra Bill Rules phát hiện ngày tương lai.
            futureTransactionTimeDetected:
                sample.specialCase === "future_time"
                    ? containsExpectedDate(
                        txnTime,
                        sample.expectedDate,
                    ) &&
                    hasReason(reasons, "tương lai")
                    : null,

            // Kiểm tra AI giữ nguyên định dạng số tiền bất thường.
            malformedAmountPreserved:
                sample.specialCase === "malformed_amount"
                    ? normalizeAmount(amount) ===
                    normalizeAmount(sample.expectedAmount)
                    : null,

            // Kiểm tra Bill Rules cảnh báo định dạng số tiền.
            malformedAmountDetected:
                sample.specialCase === "malformed_amount"
                    ? hasReason(
                        reasons,
                        "định dạng số tiền",
                    )
                    : null,

            // [ADDED P5.6.1]
            // Đảm bảo API có trả hai mảng trạng thái OCR.
            ocrStatusArraysPresent,

            // [ADDED P5.6.1]
            // Đảm bảo hai mảng trạng thái không trùng trường.
            ocrStatusListsDisjoint,

            // [ADDED P5.6.1]
            // Mã giao dịch thiếu phải được đánh dấu not_detected,
            // không được đánh dấu unreadable.
            missingTxnIdStatusDetected:
                sample.specialCase === "missing_txn_id"
                    ? !hasText(txnId) &&
                    notDetectedFields.includes("txn_id") &&
                    !unreadableFields.includes("txn_id")
                    : null,
        };

        // [UPDATED P5.6.2]
        // Một mẫu chỉ PASS khi dữ liệu và mức rủi ro đều đúng.
        const commonChecksPassed =
            aiFailed === false &&
            checks.amountDigitsMatch === true &&
            checks.senderPresent === true &&
            checks.receiverPresent === true &&
            checks.transactionDateMatches === true &&
            checks.transactionIdMatches === true &&
            checks.riskLevelMatches === true &&
            checks.balanceReminderPresent === true &&
            checks.ocrStatusArraysPresent === true &&
            checks.ocrStatusListsDisjoint === true;

        let specialCheckPassed = true;

        if (sample.specialCase === "missing_txn_id") {
            specialCheckPassed =
                checks.missingTransactionIdDetected === true &&
                checks.missingTxnIdStatusDetected === true;
        }

        if (sample.specialCase === "future_time") {
            specialCheckPassed =
                checks.futureTransactionTimeDetected === true;
        }

        if (sample.specialCase === "malformed_amount") {
            specialCheckPassed =
                checks.malformedAmountPreserved === true &&
                checks.malformedAmountDetected === true;
        }

        const validationPassed =
            response.status === 200 &&
            commonChecksPassed &&
            specialCheckPassed;

        const row: E2EResult = {
            file: sample.file,
            httpStatus: response.status,
            elapsedMs,
            aiFailed,
            riskLevel: asString(result?.risk_level),
            headline: asString(result?.headline),
            extracted,
            reasons,
            actions,
            checks,
            validationPassed,
        };

        console.log("HTTP:", response.status);
        console.log("Elapsed:", elapsedMs, "ms");
        console.log("AI Failed:", aiFailed);
        console.log("Risk:", row.riskLevel);

        console.log("Amount:", amount);
        console.log(
            "Sender:",
            asString(extracted?.sender),
        );
        console.log(
            "Receiver:",
            asString(extracted?.receiver),
        );
        console.log("Transaction ID:", txnId);
        console.log("Transaction Time:", txnTime);

        // [ADDED P5.6.1]
        // In hai danh sách trạng thái OCR để dễ đối chiếu.
        console.log(
            "Unreadable fields:",
            unreadableFields,
        );

        console.log(
            "Not detected fields:",
            notDetectedFields,
        );

        console.log("Checks:", checks);

        console.log(
            "VALIDATION:",
            validationPassed ? "PASS" : "FAIL",
        );

        return row;
    } catch (error) {
        const message =
            error instanceof Error
                ? error.name === "AbortError"
                    ? "API request timed out"
                    : error.message
                : "Unknown error";

        console.error(
            "REQUEST FAILED:",
            message,
        );

        return {
            file: sample.file,
            httpStatus: null,
            elapsedMs: Math.round(
                performance.now() - started,
            ),
            aiFailed: null,
            riskLevel: null,
            headline: null,
            extracted: null,
            reasons: [],
            actions: [],
            checks: {},
            validationPassed: false,
            error: message,
        };
    } finally {
        clearTimeout(timeout);
    }
}

async function main(): Promise<void> {
    const root = process.cwd();

    const sampleDir = path.join(
        root,
        "samples",
        "generated-preview",
    );

    const outputDir = path.join(
        root,
        "tests",
        "eval",
        "out",
    );

    await mkdir(outputDir, {
        recursive: true,
    });

    console.log("BILL E2E STARTED");
    console.log("API:", API_URL);
    console.log("Samples:", sampleDir);
    console.log("Total samples:", SAMPLES.length);

    const results: E2EResult[] = [];

    // Chạy tuần tự để tránh gửi nhiều request Ollama đồng thời.
    for (const sample of SAMPLES) {
        const result = await testSample(
            sample,
            sampleDir,
        );

        results.push(result);
    }

    const passed = results.filter(
        (result) => result.validationPassed,
    ).length;

    const report = {
        generatedAt: new Date().toISOString(),
        apiUrl: API_URL,
        total: results.length,

        httpSuccess: results.filter(
            (result) => result.httpStatus === 200,
        ).length,

        aiSuccess: results.filter(
            (result) => result.aiFailed === false,
        ).length,

        validationPassed: passed,
        validationFailed: results.length - passed,

        results,
    };

    const reportPath = path.join(
        outputDir,
        "bill-e2e-report.json",
    );

    await writeFile(
        reportPath,
        JSON.stringify(report, null, 2),
        "utf8",
    );

    console.log("\n===== BILL E2E SUMMARY =====");
    console.log("Total:", report.total);
    console.log("HTTP success:", report.httpSuccess);
    console.log("AI success:", report.aiSuccess);
    console.log(
        "Validation passed:",
        report.validationPassed,
    );
    console.log(
        "Validation failed:",
        report.validationFailed,
    );
    console.log("Report:", reportPath);

    if (passed !== results.length) {
        process.exitCode = 1;
    }
}

main().catch((error: unknown) => {
    console.error(
        "BILL_E2E_FATAL:",
        error instanceof Error
            ? error.message
            : error,
    );

    process.exitCode = 1;
});
