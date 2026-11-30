
import { describe, expect, it } from "vitest";

import type { Analysis } from "@/lib/ai/schema";

import {
    reconcileBillExtraction,
} from "@/lib/rules/bill-reconcile";

type Extracted = NonNullable<Analysis["extracted"]>;

function makeExtracted(
    overrides: Partial<Extracted> = {},
): Extracted {
    return {
        amount: "10.000.000 VND",
        sender: "Nguyen Ngoc Son",
        receiver: "10239821021",
        bank_name: "Vietinbank",
        account_hint: "10239821021",
        txn_time: "29/11/2026 10:00:00",
        txn_id: "34324314125354",
        unreadable_fields: [],
        not_detected_fields: [],
        ...overrides,
    };
}

describe("P5.1 - Bill OCR reconciliation", () => {
    const ocrText = [
        "GIAO DICH THANH CONG",
        "So tien",
        "10.000.000 VND",
        "Nguoi nhan",
        "Nguyen Ngoc Son",
        "So tai khoan",
        "10239821021",
        "Ngan hang",
        "Vietinbank",
    ].join("\n");

    it("BILL-REC-01: phát hiện AI gán tên người nhận thành người gửi", () => {
        const signals = reconcileBillExtraction(
            makeExtracted(),
            ocrText,
        );

        expect(
            signals.some((signal) =>
                signal.text.includes("người gửi"),
            ),
        ).toBe(true);
    });

    it("BILL-REC-02: phát hiện AI gán số tài khoản thành người nhận", () => {
        const signals = reconcileBillExtraction(
            makeExtracted(),
            ocrText,
        );

        expect(
            signals.some((signal) =>
                signal.text.includes("số tài khoản"),
            ),
        ).toBe(true);
    });

    it("BILL-REC-03: không cảnh báo khi vai trò được trích xuất đúng", () => {
        const signals = reconcileBillExtraction(
            makeExtracted({
                sender: null,
                receiver: "Nguyen Ngoc Son",
            }),
            ocrText,
        );

        expect(
            signals.some((signal) =>
                signal.text.includes("người nhận"),
            ),
        ).toBe(false);
    });

    it("BILL-REC-04: không kết luận khi không có OCR", () => {
        const signals = reconcileBillExtraction(
            makeExtracted(),
            undefined,
        );

        expect(signals).toEqual([]);
    });

    it("BILL-REC-05: không báo lỗi khi không có extracted", () => {
        const signals = reconcileBillExtraction(
            undefined,
            ocrText,
        );

        expect(signals).toEqual([]);
    });
});
