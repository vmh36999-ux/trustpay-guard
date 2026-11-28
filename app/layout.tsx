
import "./globals.css";
import Link from "next/link";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "TrustPay Guard — Kiểm tra trước khi tin, trước khi chuyển",
  description:
    "Trợ lý AI giúp nhận diện lừa đảo trực tuyến và lừa đảo thanh toán.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body>
        <header className="border-b bg-white">
          <div className="mx-auto flex max-w-2xl items-center justify-between p-4">
            <Link
              href="/"
              className="text-xl font-bold text-blue-700"
            >
              🛡️ TrustPay Guard
            </Link>

            <nav
              aria-label="Điều hướng chính"
              className="flex gap-4 text-base"
            >
              <Link href="/family">Người thân</Link>
              <Link href="/admin">Thống kê</Link>
              <Link href="/login">Đăng nhập</Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-2xl p-4">
          {children}
        </main>

        <footer
          aria-label="Thông tin an toàn và quyền riêng tư"
          className="mx-auto max-w-2xl p-4 text-base leading-relaxed text-slate-600"
        >
          <h2 className="mb-2 font-semibold">
            An toàn và quyền riêng tư
          </h2>

          <p>
            TrustPay Guard cung cấp gợi ý từ AI để bạn tham khảo;
            quyết định cuối cùng là của bạn. Nội dung gốc được xử lý
            để phân tích và không lưu trong lịch sử quét. Hệ thống
            có thể lưu kết quả như loại kiểm tra, mức độ rủi ro và
            tín hiệu. Khi bạn gửi báo cáo hoặc tạo yêu cầu xác minh
            với người thân, thông tin liên quan có thể được lưu để
            cung cấp các chức năng đó. Không gửi mật khẩu, OTP hoặc
            đầy đủ thông tin thẻ.
          </p>
        </footer>
      </body>
    </html>
  );
}
