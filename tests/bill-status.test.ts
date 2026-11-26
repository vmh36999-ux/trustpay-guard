
import { describe, expect, it } from "vitest";

import type { Analysis } from "@/lib/ai/schema";

import {
    applyBillSignals,
    billSignals,
} from "@/lib/rules/bill";

const NOW = new Date("2026-11-26T10:00:00.000Z");

type Extracted = NonNullable<Analysis["extracted"]>;

function makeExtracted(
    overrides: Partial<Extracted> = {},
): Extracted {
    return {
        amount: "1.250.000 VND",
        sender: "TRAN VAN A",
        receiver: "NGUYEN THI B",
        bank_name: "NGAN HANG MO PHONG A",
        account_hint: "****1234",
        txn_time: "25/11/2026 14:32:15",
        txn_id: "DEMO-TXN-001",
        unreadable_fields: [],
        not_detected_fields: [],
        ...overrides,
    };
}

function makeAnalysis(
    extracted: Extracted,
): Analysis {
    return {
        risk_level: "safe",
        confidence: 0.9,
        scam_type: "none",
        headline: "Kết quả kiểm tra bill",
        reasons: ["Thông tin đã được phân tích"],
        actions: ["Kiểm tra số dư trước khi giao hàng"],
        evidence_used: ["Văn bản OCR"],
        extracted,
        share_message: "Hãy kiểm tra giao dịch trước khi giao hàng.",
        limitations: "Chưa thể xác nhận tiền đã vào tài khoản.",
    };
}

describe("P5 - Bill extracted status reconciliation", () => {
    it("BILL-STATUS-01: trường bị thiếu được thêm vào not_detected_fields", () => {
        const analysis = makeAnalysis(
            makeExtracted({
                txn_id: null,
            }),
        );

        const signals = billSignals(
            analysis.extracted,
            NOW,
        );

        const result = applyBillSignals(
            analysis,
            signals,
        );

        expect(
            result.extracted?.txn_id,
        ).toBeNull();

        expect(
            result.extracted?.not_detected_fields,
        ).toContain("txn_id");

        expect(
            result.extracted?.unreadable_fields,
        ).not.toContain("txn_id");
    });

    it("BILL-STATUS-02: giữ unreadable_fields, không chuyển sang not_detected", () => {
        const analysis = makeAnalysis(
            makeExtracted({
                txn_id: null,
                unreadable_fields: ["txn_id"],
            }),
        );

        const signals = billSignals(
            analysis.extracted,
            NOW,
        );

        const result = applyBillSignals(
            analysis,
            signals,
        );

        expect(
            result.extracted?.unreadable_fields,
        ).toContain("txn_id");

        expect(
            result.extracted?.not_detected_fields,
        ).not.toContain("txn_id");
    });

    it("BILL-STATUS-03: trường đã có giá trị không được đánh dấu thiếu", () => {
        const analysis = makeAnalysis(
            makeExtracted({
                txn_id: "DEMO-TXN-001",
                amount: "1.00.000 VND",
            }),
        );

        const signals = billSignals(
            analysis.extracted,
            NOW,
        );

        const result = applyBillSignals(
            analysis,
            signals,
        );

        expect(
            result.extracted?.txn_id,
        ).toBe("DEMO-TXN-001");

        expect(
            result.extracted?.not_detected_fields,
        ).not.toContain("txn_id");
    });
});
