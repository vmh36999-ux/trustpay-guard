
import {
    mkdir,
    readdir,
    readFile,
    writeFile,
} from "node:fs/promises";

import path from "node:path";

import {
    extractTextFromImage,
    shutdownOCRWorker,
} from "../lib/ai/ocr";

type OcrResult =
    | {
        file: string;
        success: true;
        text: string;
    }
    | {
        file: string;
        success: false;
        error: string;
    };

async function main(): Promise<void> {
    const root = process.cwd();
    const sampleDir = path.join(
    root,
    "samples",
    "generated-preview",);

    const files = (await readdir(sampleDir))
        .filter((file) =>
            /^bill-(valid|anomaly)-\d+\.png$/i.test(file),
        )
        .sort();

    if (files.length !== 6) {
        throw new Error(
            `Expected 6 bill images, found ${files.length}.`,
        );
    }

    const results: OcrResult[] = [];

    console.log(`Found ${files.length} bill samples.`);

    try {
        for (const file of files) {
            console.log(`\n===== OCR: ${file} =====`);

            const imagePath = path.join(sampleDir, file);
            const imageBuffer = await readFile(imagePath);

            try {
                const text = await extractTextFromImage(
                    imageBuffer.toString("base64"),
                );

                console.log(text);

                results.push({
                    file,
                    success: true,
                    text,
                });
            } catch (error) {
                const message =
                    error instanceof Error
                        ? error.message
                        : "Unknown OCR error";

                console.error(`OCR FAILED: ${message}`);

                results.push({
                    file,
                    success: false,
                    error: message,
                });
            }
        }
    } finally {
        await shutdownOCRWorker();
    }

    const outputDir = path.join(
        root,
        "tests",
        "eval",
        "out",
    );

    await mkdir(outputDir, { recursive: true });

    const reportPath = path.join(
        outputDir,
        "bill-ocr-preview-report.json",
    );

    await writeFile(
        reportPath,
        JSON.stringify(
            {
                generatedAt: new Date().toISOString(),
                sampleCount: files.length,
                successCount: results.filter(
                    (result) => result.success,
                ).length,
                failureCount: results.filter(
                    (result) => !result.success,
                ).length,
                results,
            },
            null,
            2,
        ),
        "utf8",
    );

    const successCount = results.filter(
        (result) => result.success,
    ).length;

    console.log("\n===== OCR SUMMARY =====");
    console.log(`Total: ${results.length}`);
    console.log(`Success: ${successCount}`);
    console.log(`Failed: ${results.length - successCount}`);
    console.log(`Report: ${reportPath}`);

    if (successCount !== results.length) {
        process.exitCode = 1;
    }
}

main().catch((error: unknown) => {
    console.error(
        "BILL_OCR_TEST_FAILED",
        error instanceof Error ? error.message : error,
    );

    process.exitCode = 1;
});
