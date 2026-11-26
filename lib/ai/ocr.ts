
import { createWorker, PSM } from "tesseract.js";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Nhận diện cả tiếng Việt và tiếng Anh.
const OCR_LANGUAGES = ["vie", "eng"];

// Đường dẫn tuyệt đối đến Node Worker của Tesseract.js.
const OCR_WORKER_PATH = resolve(
    process.cwd(),
    "node_modules",
    "tesseract.js",
    "src",
    "worker-script",
    "node",
    "index.js",
);

// Cấu hình OCR thông thường: một khối văn bản.
const OCR_DEFAULT_PARAMETERS = {
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    tessedit_char_whitelist: "",
    preserve_interword_spaces: "0",
};

// Cấu hình OCR bổ sung: tìm các vùng chữ rải rác trên ảnh.
const OCR_SPARSE_PARAMETERS = {
    tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    tessedit_char_whitelist: "",
    preserve_interword_spaces: "1",
};

type OcrWorker = Awaited<ReturnType<typeof createWorker>>;

let workerPromise: Promise<OcrWorker> | null = null;

// Xếp hàng tác vụ OCR để tránh thay đổi cấu hình worker đồng thời.
let workerQueue: Promise<void> = Promise.resolve();

function getWorker(): Promise<OcrWorker> {
    if (!workerPromise) {
        if (!existsSync(OCR_WORKER_PATH)) {
            throw new Error(
                `OCR_WORKER_NOT_FOUND: ${OCR_WORKER_PATH}`,
            );
        }

        workerPromise = createWorker(OCR_LANGUAGES, 1, {
            workerPath: OCR_WORKER_PATH,
            cacheMethod: "write",
        }).catch((error: unknown) => {
            workerPromise = null;
            throw error;
        });
    }

    return workerPromise;
}

/**
 * Kiểm tra văn bản OCR có dấu hiệu là biên nhận chuyển khoản.
 *
 * Chuẩn hóa dấu tiếng Việt để hỗ trợ cả văn bản có dấu và không dấu.
 */
function isLikelyTransferReceipt(text: string): boolean {
    const normalized = text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase();

    const receiptSignals = [
        "BIEN NHAN",
        "CHUYEN TIEN",
        "SO TIEN",
        "TRANSFER RECEIPT",
        "PAYMENT RECEIPT",
    ];

    return receiptSignals.some((signal) =>
        normalized.includes(signal),
    );
}

/**
 * Làm sạch văn bản OCR nhưng vẫn giữ cấu trúc dòng.
 */
function normalizeOcrText(rawText: string): string {
    return rawText
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/**
 * Chạy OCR toàn ảnh.
 *
 * Với biên nhận chuyển khoản, chạy thêm một lượt PSM 11
 * để thử nhận diện các vùng chữ mà lượt đầu có thể bỏ sót.
 */
async function recognizeImage(
    imageBuffer: Buffer,
): Promise<string> {
    const job = workerQueue.then(async () => {
        const worker = await getWorker();

        // Luôn bắt đầu với cấu hình OCR thông thường.
        await worker.setParameters(OCR_DEFAULT_PARAMETERS);

        const primaryResult = await worker.recognize(imageBuffer);
        const primaryText = primaryResult.data.text;

        // Không phải biên nhận thì giữ nguyên một lượt OCR.
        if (!isLikelyTransferReceipt(primaryText)) {
            return primaryText;
        }

        let supplementalText = "";

        try {
            // Chạy lượt nhận diện bổ sung với PSM 11.
            await worker.setParameters(OCR_SPARSE_PARAMETERS);

            const supplementalResult =
                await worker.recognize(imageBuffer);

            supplementalText = supplementalResult.data.text.trim();
        } catch (error) {
            // Không làm mất kết quả OCR chính nếu lượt bổ sung thất bại.
            const message =
                error instanceof Error
                    ? error.message
                    : "Unknown supplemental OCR error";

            console.warn(
                `[OCR] Supplemental recognition failed: ${message}`,
            );
        } finally {
            // Khôi phục cấu hình để không ảnh hưởng ảnh tiếp theo.
            await worker.setParameters(OCR_DEFAULT_PARAMETERS);
        }

        if (!supplementalText) {
            return primaryText;
        }

        return [
            primaryText,
            "",
            "===== OCR SUPPLEMENTAL (PSM 11 - SPARSE TEXT) =====",
            supplementalText,
        ].join("\n");
    });

    // Một job thất bại không chặn các job tiếp theo.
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

    const text = normalizeOcrText(rawText);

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
