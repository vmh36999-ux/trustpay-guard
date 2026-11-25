
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
    extractTextFromImage,
    shutdownOCRWorker,
} from "../lib/ai/ocr";
import { sniffImageType } from "../lib/image";

async function main(): Promise<void> {
    const inputPath = process.argv[2];

    if (!inputPath) {
        throw new Error(
            "Usage: npx tsx scripts/test-ocr.ts <image-path>",
        );
    }

    const filePath = resolve(inputPath);
    const imageBuffer = await readFile(filePath);
    const base64 = imageBuffer.toString("base64");

    const mediaType = sniffImageType(base64);

    if (!mediaType) {
        throw new Error("OCR_UNSUPPORTED_IMAGE_FORMAT");
    }

    console.log("OCR_STARTED");
    console.log("Image:", filePath);
    console.log("Type:", mediaType);

    const extractedText = await extractTextFromImage(base64);

    console.log("\nOCR_SUCCESS");
    console.log("Characters:", extractedText.length);
    console.log("\n----- EXTRACTED TEXT -----");
    console.log(extractedText);
}

main()
    .catch((error: unknown) => {
        console.error(
            "OCR_TEST_FAILED:",
            error instanceof Error ? error.message : String(error),
        );
        process.exitCode = 1;
    })
    .finally(async () => {
        try {
            await shutdownOCRWorker();
        } catch (error) {
            console.error("OCR_WORKER_SHUTDOWN_FAILED:", error);
            process.exitCode = 1;
        }
    });
