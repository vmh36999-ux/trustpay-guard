
/**
 * Giới hạn ảnh gốc gửi kèm request Bill Scan.
 */
export const MAX_FORENSIC_IMAGE_BYTES =
    2 * 1024 * 1024;

/**
 * Tổng request multipart gồm:
 * - imageBase64 dành cho OCR
 * - originalImage dành cho Forensics
 * - multipart headers và boundary
 */
export const MAX_BILL_MULTIPART_REQUEST_BYTES =
    4 * 1024 * 1024;

/**
 * Giữ tương thích với JSON API cũ.
 *
 * Body.imageBase64 cho phép tối đa 7.000.000 ký tự,
 * nên giới hạn request có thêm một khoảng nhỏ cho JSON.
 */
export const MAX_BILL_JSON_REQUEST_BYTES =
    7_100_000;
