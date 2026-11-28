import "./globals.css";
import type { Metadata, Viewport } from "next";
import AppHeader from "@/components/AppHeader";

export const metadata: Metadata = {
  title: "TrustPay Guard — Kiểm tra trước khi tin, trước khi chuyển",
  description:
    "Trợ lý AI giúp nhận diện dấu hiệu lừa đảo trực tuyến, kiểm tra bill chuyển khoản và xác minh cùng người thân.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1456c0",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body>
        <a className="skip-link" href="#main-content">Bỏ qua điều hướng, đến nội dung chính</a>
        <AppHeader />

        <main id="main-content" className="site-main">
          {children}
        </main>

        <footer className="site-footer" aria-label="Thông tin an toàn và quyền riêng tư">
          <div className="site-footer-inner">
            <div>
              <h2 className="footer-title">An toàn và quyền riêng tư</h2>
              <p>
                TrustPay Guard cung cấp gợi ý từ AI để bạn tham khảo; quyết định cuối cùng là của bạn.
                Nội dung gốc được xử lý để phân tích và không lưu trong lịch sử quét. Hệ thống có thể
                lưu kết quả như loại kiểm tra, mức độ rủi ro và tín hiệu. Khi bạn gửi báo cáo hoặc tạo
                yêu cầu xác minh với người thân, thông tin liên quan có thể được lưu để cung cấp các
                chức năng đó. Không gửi mật khẩu, OTP hoặc đầy đủ thông tin thẻ.
              </p>
            </div>
            <p className="footer-note">TrustPay Guard · Hỗ trợ nhận diện rủi ro, không thay thế xác minh qua ngân hàng hoặc cơ quan chính thức.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
