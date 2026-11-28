
import { describe, expect, it } from "vitest";
import { maskSensitive } from "@/lib/privacy/mask";

describe("maskSensitive", () => {
    describe("Phone number masking", () => {
        it("MASK-01: che số điện thoại Việt Nam", () => {
            expect(maskSensitive("Liên hệ 0912345678"))
                .toBe("Liên hệ ****5678");
        });

        it("MASK-02: che số điện thoại có dấu phân cách", () => {
            expect(maskSensitive("SĐT: 090 123 4567"))
                .toBe("SĐT: ****4567");
        });

        it("MASK-03: che số điện thoại mã quốc gia +84", () => {
            expect(maskSensitive("Gọi +84912345678"))
                .toBe("Gọi ****5678");
        });

        it("MASK-04: giữ nguyên chuỗi số thông thường", () => {
            expect(maskSensitive("Mã đơn hàng 1234567890"))
                .toBe("Mã đơn hàng 1234567890");
        });
    });

    describe("Email masking", () => {
        it("MASK-05: che phần tên email và giữ domain", () => {
            expect(maskSensitive("Email: example@gmail.com"))
                .toBe("Email: e******@gmail.com");
        });

        it("MASK-06: xử lý email có subdomain", () => {
            expect(maskSensitive("admin@support.example.com"))
                .toBe("a****@support.example.com");
        });
    });

    describe("Bank account masking", () => {
        it("MASK-07: che số tài khoản có nhãn STK", () => {
            expect(maskSensitive("STK: 012345678901"))
                .toBe("STK: ****8901");
        });

        it("MASK-08: che tài khoản có khoảng trắng", () => {
            expect(maskSensitive("Số tài khoản: 1234 5678 9012"))
                .toBe("Số tài khoản: ****9012");
        });

        it("MASK-09: giữ nguyên mã giao dịch", () => {
            expect(maskSensitive("Mã giao dịch TXN-2026-000001"))
                .toBe("Mã giao dịch TXN-2026-000001");
        });
    });

    describe("Credential masking", () => {
        it("MASK-10: che OTP", () => {
            expect(maskSensitive("OTP: 123456"))
                .toBe("OTP: [MÃ]");
        });

        it("MASK-11: che mã xác thực", () => {
            expect(maskSensitive("Mã xác thực là 654321"))
                .toBe("Mã xác thực là [MÃ]");
        });

        it("MASK-12: che mã PIN", () => {
            expect(maskSensitive("Mã PIN: 1234"))
                .toBe("Mã PIN: [MÃ]");
        });

        it("MASK-13: che mật khẩu tiếng Việt", () => {
            expect(maskSensitive("Mật khẩu: DemoPass!123"))
                .toBe("Mật khẩu: [ĐÃ CHE]");
        });

        it("MASK-14: che password tiếng Anh", () => {
            expect(maskSensitive("Password=Secret123"))
                .toBe("Password=[ĐÃ CHE]");
        });
    });

    describe("Identity and card masking", () => {
        it("MASK-15: che CCCD 12 chữ số", () => {
            expect(maskSensitive("CCCD 079123456789"))
                .toBe("CCCD [CCCD]");
        });

        it("MASK-16: che số thẻ ngân hàng", () => {
            expect(maskSensitive("Card: 4111 1111 1111 1111"))
                .toBe("Card: ****1111");
        });
    });

    describe("Normal content preservation", () => {
        it("MASK-17: giữ nguyên số tiền và mã giao dịch", () => {
            const input =
                "Chuyển 150000 VND, mã giao dịch TXN-2026-000001, ngày 27/11/2026.";

            expect(maskSensitive(input)).toBe(input);
        });

        it("MASK-18: giữ nguyên nội dung tiếng Việt", () => {
            const input =
                "Mẹ nhận được thông báo nhận thưởng và muốn kiểm tra trước khi chuyển tiền.";

            expect(maskSensitive(input)).toBe(input);
        });

        it("MASK-19: xử lý chuỗi rỗng", () => {
            expect(maskSensitive("")).toBe("");
        });
    });
});
