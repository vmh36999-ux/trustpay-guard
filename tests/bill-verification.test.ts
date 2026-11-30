
import { describe, expect, it } from "vitest";
import { BILL_VERIFICATION_UNVERIFIED } from "@/lib/bill/verification";

describe("P5.3 - Bill verification status", () => {
    it("BILL-VERIFY-01: mặc định luôn là unverified", () => {
        expect(BILL_VERIFICATION_UNVERIFIED.status).toBe("unverified");
    });

    it("BILL-VERIFY-02: chưa có provider hoặc thời gian xác minh", () => {
        expect(BILL_VERIFICATION_UNVERIFIED.provider).toBeNull();
        expect(BILL_VERIFICATION_UNVERIFIED.checkedAt).toBeNull();
    });

    it("BILL-VERIFY-03: có thông báo rằng giao dịch chưa được xác minh", () => {
        expect(BILL_VERIFICATION_UNVERIFIED.message).toContain(
            "Chưa xác minh"
        );
    });
});
