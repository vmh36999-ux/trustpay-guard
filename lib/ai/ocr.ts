
import { createWorker } from "tesseract.js";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// UPDATED: Nhận diện cả tiếng Việt và tiếng Anh.
const OCR_LANGUAGES = ["vie", "eng"];
// UPDATED: Đường dẫn tuyệt đối đến Node Worker của Tesseract.js.
const OCR_WORKER_PATH = resolve(
    process.cwd(),
    "node_modules",
    "tesseract.js",
    "src",
    "worker-script",
    "node",
    "index.js",
);
// UPDATED: Chia sẻ một worker giữa các request.
type OcrWorker = Awaited<ReturnType<typeof createWorker>>;

let workerPromise: Promise<OcrWorker> | null = null;

// UPDATED: Xếp hàng tác vụ OCR để tránh xử lý nhiều ảnh đồng thời.
let workerQueue: Promise<void> = Promise.resolve();

function getWorker(): Promise<OcrWorker> {
    if (!workerPromise) {
        // UPDATED: Kiểm tra worker trước khi khởi tạo.
        if (!existsSync(OCR_WORKER_PATH)) {
            throw new Error(
                `OCR_WORKER_NOT_FOUND: ${OCR_WORKER_PATH}`,
            );
        }

        workerPromise = createWorker(OCR_LANGUAGES, 1, {
            // UPDATED: Chỉ định đúng Node Worker trong node_modules.
            workerPath: OCR_WORKER_PATH,
            cacheMethod: "write",
        }).catch((error: unknown) => {
            workerPromise = null;
            throw error;
        });
    }

    return workerPromise;
}

async function recognizeImage(
    imageBuffer: Buffer,
): Promise<string> {
    const job = workerQueue.then(async () => {
        const worker = await getWorker();

        const {
            data: { text },
        } = await worker.recognize(imageBuffer);

        return text;
    });

    // Dù một job thất bại, job tiếp theo vẫn được chạy.
    workerQueue = job.then(
        () => undefined,
        () => undefined,
    );

    return job;
}

/**
 * Trích xuất văn bản từ ảnh Base64.
 *
 * Không kết luận ảnh thật hay giả.
 * Chỉ trả về nội dung OCR để AI phân tích ở bước sau.
 */
export async function extractTextFromImage(
    imageBase64: string,
): Promise<string> {
    const cleanBase64 = imageBase64.replace(
        /^data:image\/(?:jpeg|png|webp);base64,/i,
        "",
    );

    const imageBuffer = Buffer.from(cleanBase64, "base64");

    if (imageBuffer.length === 0) {
        throw new Error("OCR_EMPTY_IMAGE");
    }

    const rawText = await recognizeImage(imageBuffer);

    // UPDATED: Chuẩn hóa khoảng trắng nhưng giữ cấu trúc dòng.
    const text = rawText
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    if (!text) {
        throw new Error("OCR_NO_TEXT_DETECTED");
    }

    return text;
}

export async function shutdownOCRWorker(): Promise<void> {
    // Chờ các tác vụ OCR đang xếp hàng hoàn tất.
    const shutdownJob = workerQueue.then(async () => {
        if (!workerPromise) return;

        const currentWorkerPromise = workerPromise;
        workerPromise = null;

        const worker = await currentWorkerPromise;
        await worker.terminate();
    });

    workerQueue = shutdownJob.then(
        () => undefined,
        () => undefined,
    );

    await shutdownJob;
}
