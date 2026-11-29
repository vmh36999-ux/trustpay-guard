
import { describe, expect, it } from "vitest";
import { routeRagCategory } from "@/lib/rag/routing";

describe("RAG topic routing", () => {
    it("routes OTP requests to otp_safety", () => {
        expect(
            routeRagCategory(
                "Người gọi yêu cầu tôi đọc mã OTP để xác thực.",
                "text",
            ),
        ).toBe("otp_safety");
    });

    it("routes fake phishing links to phishing", () => {
        expect(
            routeRagCategory(
                "Đường link giả mạo ngân hàng yêu cầu đăng nhập.",
                "text",
            ),
        ).toBe("phishing");
    });

    it("routes recruitment fee requests to job_scam", () => {
        expect(
            routeRagCategory(
                "Nhà tuyển dụng yêu cầu ứng viên đóng phí hồ sơ và đặt cọc.",
                "text",
            ),
        ).toBe("job_scam");
    });

    it("routes bill scans to fake_payment", () => {
        expect(
            routeRagCategory(
                "Nội dung OCR của biên nhận chuyển khoản.",
                "bill",
            ),
        ).toBe("fake_payment");
    });

    it("routes URL scans to phishing", () => {
        expect(
            routeRagCategory(
                "https://example.com",
                "url",
            ),
        ).toBe("phishing");
    });

    it("skips normal delivery notifications", () => {
        expect(
            routeRagCategory(
                "Đơn hàng của bạn đã được giao thành công. Cảm ơn bạn đã mua hàng.",
                "text",
            ),
        ).toBeNull();
    });

    it("skips unrelated greetings", () => {
        expect(
            routeRagCategory(
                "Xin chào, chúc bạn một ngày làm việc vui vẻ.",
                "text",
            ),
        ).toBeNull();
    });

    it("skips text without a known topic", () => {
        expect(
            routeRagCategory(
                "Tôi muốn hỏi thông tin chung về dịch vụ.",
                "text",
            ),
        ).toBeNull();
    });
});
