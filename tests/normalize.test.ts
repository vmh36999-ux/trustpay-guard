
import { describe, expect, it } from "vitest";
import { normalizeToolInput } from "@/lib/ai/normalize";

function getExtracted(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object") {
        throw new Error("Expected normalized object");
    }

    const extracted = (value as Record<string, unknown>).extracted;

    if (
        !extracted ||
        typeof extracted !== "object" ||
        Array.isArray(extracted)
    ) {
        throw new Error("Expected extracted object");
    }

    return extracted as Record<string, unknown>;
}

describe("normalizeToolInput - bill extracted", () => {
    it("bổ sung trường mới khi nhận dữ liệu định dạng cũ", () => {
        const result = normalizeToolInput({
            extracted: {
                amount: "1.000.000 VND",
                sender: "Nguyen Van A",
                receiver: "Nguyen Van B",
                account_hint: "****1234",
                txn_time: "26/11/2026 16:00",
                txn_id: "TX123456",
            },
        });

        const extracted = getExtracted(result);

        expect(extracted.bank_name).toBeNull();
        expect(extracted.unreadable_fields).toEqual([]);
        expect(extracted.not_detected_fields).toEqual([]);
    });

    it("giữ lại ngân hàng và trạng thái OCR", () => {
        const result = normalizeToolInput({
            extracted: {
                amount: "1.000.000 VND",
                sender: "Nguyen Van A",
                receiver: null,
                bank_name: "Vietcombank",
                account_hint: null,
                txn_time: null,
                txn_id: null,
                unreadable_fields: ["txn_id"],
                not_detected_fields: ["receiver", "txn_time"],
            },
        });

        const extracted = getExtracted(result);

        expect(extracted.bank_name).toBe("Vietcombank");
        expect(extracted.unreadable_fields).toEqual(["txn_id"]);
        expect(extracted.not_detected_fields).toEqual([
            "receiver",
            "txn_time",
        ]);
    });

    it("loại bỏ trường không hợp lệ và trạng thái trùng lặp", () => {
        const result = normalizeToolInput({
            extracted: {
                amount: null,
                sender: null,
                receiver: null,
                bank_name: null,
                account_hint: null,
                txn_time: null,
                txn_id: null,
                unreadable_fields: [
                    "txn_id",
                    "txn_id",
                    "invalid_field",
                ],
                not_detected_fields: [
                    "txn_id",
                    "receiver",
                    "receiver",
                ],
            },
        });

        const extracted = getExtracted(result);

        expect(extracted.unreadable_fields).toEqual(["txn_id"]);
        expect(extracted.not_detected_fields).toEqual(["receiver"]);
    });

    it("không giữ trạng thái nếu trường đã trích xuất được giá trị", () => {
        const result = normalizeToolInput({
            extracted: {
                amount: "500000",
                sender: null,
                receiver: null,
                bank_name: null,
                account_hint: null,
                txn_time: null,
                txn_id: null,
                unreadable_fields: ["amount"],
                not_detected_fields: ["amount", "txn_id"],
            },
        });

        const extracted = getExtracted(result);

        expect(extracted.unreadable_fields).toEqual([]);
        expect(extracted.not_detected_fields).toEqual(["txn_id"]);
    });

    it("xóa extracted rỗng nếu không có dữ liệu hoặc trạng thái", () => {
        const result = normalizeToolInput({
            extracted: {
                amount: null,
                sender: null,
                receiver: null,
                bank_name: null,
                account_hint: null,
                txn_time: null,
                txn_id: null,
            },
        });

        expect(
            (result as Record<string, unknown>).extracted,
        ).toBeUndefined();
    });

    it("giữ trạng thái ngay cả khi không trích xuất được giá trị", () => {
        const result = normalizeToolInput({
            extracted: {
                amount: null,
                sender: null,
                receiver: null,
                bank_name: null,
                account_hint: null,
                txn_time: null,
                txn_id: null,
                unreadable_fields: ["amount"],
                not_detected_fields: [],
            },
        });

        const extracted = getExtracted(result);

        expect(extracted.amount).toBeNull();
        expect(extracted.unreadable_fields).toEqual(["amount"]);
    });
});
