import "./globals.css";
import Link from "next/link";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "TrustPay Guard — Kiểm tra trước khi tin, trước khi chuyển",
  description: "Trợ lý AI giúp nhận diện lừa đảo trực tuyến và lừa đảo thanh toán.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <header className="border-b bg-white">
          <div className="mx-auto flex max-w-2xl items-center justify-between p-4">
            <Link href="/" className="text-xl font-bold text-blue-700">🛡️ TrustPay Guard</Link>
            <nav className="flex gap-4 text-base">
              <Link href="/family">Người thân</Link>
              <Link href="/admin">Thống kê</Link>
              <Link href="/login">Đăng nhập</Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-2xl p-4">{children}</main>
        <footer className="mx-auto max-w-2xl p-4 text-sm text-slate-500">
          Đây là gợi ý của AI để bạn tham khảo, quyết định cuối cùng là của bạn. Nội dung bạn gửi chỉ dùng để phân tích, không được lưu lại.
        </footer>
      </body>
    </html>
  );
}
