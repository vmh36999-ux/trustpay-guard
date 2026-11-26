
import { describe, expect, it } from "vitest";

import type { Analysis } from "@/lib/ai/schema";
import type { Signal } from "@/lib/rules/text";

import {
    applyBillSignals,
    billSignals,
    isPlausibleAmountFormat,
} from "@/lib/rules/bill";

type BillExtracted = NonNullable<Analysis["extracted"]>;

const NOW = new Date("2026-11-26T10:00:00.000Z");

const BALANCE_REMINDER =
    "Trước khi giao hàng, mở ứng dụng ngân hàng chính thức để kiểm tra số dư và lịch sử giao dịch.";

function makeExtracted(
    overrides: Partial<BillExtracted> = {},
): BillExtracted {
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
    overrides: Partial<Analysis> = {},
): Analysis {
    return {
        risk_level: "safe",
        headline: "Giao dịch có vẻ an toàn",
        reasons: ["Kết quả phân tích ban đầu"],
        evidence_used: ["Thông tin giao dịch"],
        actions: ["Kiểm tra thông tin trước khi giao hàng"],
        share_message: "Hãy xác minh giao dịch trước khi giao hàng.",
        limitations: "Chưa thể xác nhận tiền đã vào tài khoản.",
        extracted: makeExtracted(),
        ...overrides,
    } as Analysis;
}

const testSignal: Signal = {
    text: "Có thông tin giao dịch cần xác minh.",
    level: "suspicious",
};

describe("P5 - Bill Rules", () => {
    describe("isPlausibleAmountFormat", () => {
        it("BILL-01: chấp nhận số nguyên", () => {
            expect(isPlausibleAmountFormat("1000000")).toBe(true);
        });

        it("BILL-02: chấp nhận dấu chấm phân nhóm hàng nghìn", () => {
            expect(isPlausibleAmountFormat("1.250.000 VND")).toBe(true);
        });

        it("BILL-03: chấp nhận dấu phẩy phân nhóm hàng nghìn", () => {
            expect(isPlausibleAmountFormat("2,500,000 VND")).toBe(true);
        });

        it("BILL-04: chấp nhận khoảng trắng phân nhóm hàng nghìn", () => {
            expect(isPlausibleAmountFormat("850 000 VND")).toBe(true);
        });

        it("BILL-05: chấp nhận số thập phân dùng dấu chấm", () => {
            expect(isPlausibleAmountFormat("1000.50")).toBe(true);
        });

        it("BILL-06: chấp nhận số thập phân dùng dấu phẩy", () => {
            expect(isPlausibleAmountFormat("1000,50")).toBe(true);
        });

        it("BILL-07: chấp nhận định dạng 1.000.000,50", () => {
            expect(isPlausibleAmountFormat("1.000.000,50")).toBe(true);
        });

        it("BILL-08: chấp nhận định dạng 1,000,000.50", () => {
            expect(isPlausibleAmountFormat("1,000,000.50")).toBe(true);
        });

        it("BILL-09: chấp nhận tiền tệ ở phía trước", () => {
            expect(isPlausibleAmountFormat("VND 1.250.000")).toBe(true);
        });

        it("BILL-10: chấp nhận ký hiệu tiền tệ phía sau", () => {
            expect(isPlausibleAmountFormat("1.250.000 đ")).toBe(true);
        });

        it("BILL-11: từ chối định dạng bất thường 1.00.000", () => {
            expect(isPlausibleAmountFormat("1.00.000 VND")).toBe(false);
        });

        it("BILL-12: từ chối nhóm chữ số không đúng 12.34.567", () => {
            expect(isPlausibleAmountFormat("12.34.567")).toBe(false);
        });

        it("BILL-13: từ chối dấu phân cách lặp sai", () => {
            expect(isPlausibleAmountFormat("1,,000")).toBe(false);
        });

        it("BILL-14: từ chối chuỗi rỗng", () => {
            expect(isPlausibleAmountFormat("")).toBe(false);
        });

        it("BILL-15: từ chối chuỗi không chứa số tiền", () => {
            expect(isPlausibleAmountFormat("ONE MILLION")).toBe(false);
        });

        it("BILL-16: từ chối số tiền âm", () => {
            expect(isPlausibleAmountFormat("-100000")).toBe(false);
        });
    });

    describe("billSignals - missing fields", () => {
        it("BILL-17: trả về cảnh báo khi không có extracted", () => {
            const signals = billSignals(undefined, NOW);

            expect(signals).toHaveLength(1);
            expect(signals[0].level).toBe("suspicious");
            expect(signals[0].text).toContain("Chưa trích xuất được");
        });

        it.each([
            "amount",
            "sender",
            "receiver",
            "txn_time",
            "txn_id",
        ] as const)(
            "BILL-18: phát hiện trường %s bị thiếu",
            (field) => {
                const extracted = makeExtracted({
                    [field]: null,
                } as Partial<BillExtracted>);

                const signals = billSignals(extracted, NOW);

                expect(signals).toHaveLength(1);
                expect(signals[0].level).toBe("suspicious");
            },
        );
    });

    describe("billSignals - amount", () => {
        it("BILL-19: không cảnh báo khi định dạng tiền hợp lệ", () => {
            const signals = billSignals(
                makeExtracted({ amount: "1.250.000 VND" }),
                NOW,
            );

            expect(signals).toHaveLength(0);
        });

        it("BILL-20: cảnh báo khi định dạng tiền bất thường", () => {
            const signals = billSignals(
                makeExtracted({ amount: "1.00.000 VND" }),
                NOW,
            );

            expect(signals).toHaveLength(1);
            expect(signals[0].text).toContain("Định dạng số tiền");
            expect(signals[0].level).toBe("suspicious");
        });
    });

    describe("billSignals - transaction time", () => {
        it("BILL-21: phát hiện ngày giao dịch trong tương lai", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "31/12/2026",
                }),
                NOW,
            );

            expect(signals.some(
                (signal) => signal.text.includes("tương lai"),
            )).toBe(true);
        });

        it("BILL-22: phát hiện thời gian giao dịch tương lai", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "26/11/2026 17:30:00",
                }),
                NOW,
            );

            expect(signals.some(
                (signal) => signal.text.includes("tương lai"),
            )).toBe(true);
        });

        it("BILL-23: không cảnh báo thời gian tương lai trong ngưỡng 2 phút", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "26/11/2026 17:01:30",
                }),
                NOW,
            );

            expect(signals).toHaveLength(0);
        });

        it("BILL-24: cảnh báo khi vượt ngưỡng tương lai 2 phút", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "26/11/2026 17:03:00",
                }),
                NOW,
            );

            expect(signals.some(
                (signal) => signal.text.includes("tương lai"),
            )).toBe(true);
        });

        it("BILL-25: không cảnh báo giao dịch trong quá khứ", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "26/11/2026 16:00:00",
                }),
                NOW,
            );

            expect(signals).toHaveLength(0);
        });

        it("BILL-26: không coi ngày không hợp lệ là ngày tương lai", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "31/02/2026 20:00:00",
                }),
                NOW,
            );

            expect(signals).toHaveLength(0);
        });

        it("BILL-27: cảnh báo ngày tương lai dạng ISO", () => {
            const signals = billSignals(
                makeExtracted({
                    txn_time: "2026-12-01",
                }),
                NOW,
            );

            expect(signals.some(
                (signal) => signal.text.includes("tương lai"),
            )).toBe(true);
        });
    });

    describe("applyBillSignals", () => {
        it("BILL-28: trả về chính analysis nếu không có signal", () => {
            const analysis = makeAnalysis();

            const result = applyBillSignals(analysis, []);

            expect(result).toBe(analysis);
        });

        it("BILL-29: nâng safe thành suspicious khi có signal", () => {
            const analysis = makeAnalysis();

            const result = applyBillSignals(analysis, [testSignal]);

            expect(result.risk_level).toBe("suspicious");
            expect(result.headline).toContain("Bill");
        });

        it("BILL-30: giữ nguyên suspicious", () => {
            const analysis = makeAnalysis({
                risk_level: "suspicious",
            });

            const result = applyBillSignals(analysis, [testSignal]);

            expect(result.risk_level).toBe("suspicious");
        });

        it("BILL-31: không hạ dangerous xuống mức thấp hơn", () => {
            const analysis = makeAnalysis({
                risk_level: "dangerous",
            });

            const result = applyBillSignals(analysis, [testSignal]);

            expect(result.risk_level).toBe("dangerous");
        });

        it("BILL-32: luôn bổ sung nhắc nhở kiểm tra số dư", () => {
            const result = applyBillSignals(
                makeAnalysis(),
                [testSignal],
            );

            expect(result.actions).toContain(BALANCE_REMINDER);
        });

        it("BILL-33: không thêm trùng nhắc nhở kiểm tra số dư", () => {
            const analysis = makeAnalysis({
                actions: [BALANCE_REMINDER],
            });

            const result = applyBillSignals(analysis, [testSignal]);

            expect(
                result.actions.filter(
                    (action) => action === BALANCE_REMINDER,
                ),
            ).toHaveLength(1);
        });

        it("BILL-34: đưa signal vào reasons và evidence_used", () => {
            const result = applyBillSignals(
                makeAnalysis(),
                [testSignal],
            );

            expect(result.reasons).toContain(testSignal.text);
            expect(result.evidence_used).toContain(testSignal.text);
        });

        it("BILL-35: không tạo reason trùng lặp", () => {
            const analysis = makeAnalysis({
                reasons: [testSignal.text],
            });

            const result = applyBillSignals(
                analysis,
                [testSignal],
            );

            expect(
                result.reasons.filter(
                    (reason) => reason === testSignal.text,
                ),
            ).toHaveLength(1);
        });

        it("BILL-36: không nâng signal Bill Rules lên dangerous", () => {
            const signals = billSignals(
                makeExtracted({
                    amount: "1.00.000 VND",
                    txn_id: null,
                }),
                NOW,
            );

            expect(signals.length).toBeGreaterThan(0);
            expect(
                signals.every(
                    (signal) => signal.level === "suspicious",
                ),
            ).toBe(true);
        });
    });
});
