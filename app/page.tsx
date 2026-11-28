import Link from "next/link";
import PageHeader from "@/components/PageHeader";

const SERVICES = [
  {
    href: "/scan",
    mark: "01",
    title: "Kiểm tra tin nhắn và đường link",
    description: "Dán nội dung đáng ngờ hoặc chọn ảnh để nhận diện dấu hiệu giả mạo, dụ chuyển tiền và đánh cắp thông tin.",
    action: "Bắt đầu kiểm tra",
  },
  {
    href: "/bill",
    mark: "02",
    title: "Kiểm tra bill chuyển khoản",
    description: "Đọc thông tin trên ảnh biên nhận và tìm dấu hiệu bất thường trước khi xác nhận giao hàng.",
    action: "Kiểm tra bill",
  },
  {
    href: "/lookup",
    mark: "03",
    title: "Tra cứu tài khoản, số điện thoại, link",
    description: "Tham khảo dữ liệu báo cáo cộng đồng. Không có báo cáo không đồng nghĩa đối tượng an toàn.",
    action: "Mở tra cứu",
  },
  {
    href: "/family",
    mark: "04",
    title: "Nhờ người thân xác minh",
    description: "Tạo link để người thân cùng kiểm tra tình huống trước khi bạn chuyển tiền hoặc cung cấp thông tin.",
    action: "Tạo yêu cầu xác minh",
  },
];

export default function HomePage() {
  return (
    <div className="page-shell">
      <PageHeader
        eyebrow="TRỢ LÝ AN TOÀN GIAO DỊCH"
        title="Dừng một chút, kiểm tra trước khi chuyển tiền"
        description="TrustPay Guard giúp bạn xem xét tin nhắn, đường link, hóa đơn chuyển khoản và thông tin liên hệ có dấu hiệu lừa đảo."
      />

      <section className="alert alert-warning mb-7" aria-labelledby="safety-first">
        <h2 id="safety-first" className="text-lg font-bold">Nguyên tắc an toàn</h2>
        <p className="mt-1">
          Không cung cấp OTP, mật khẩu hoặc thông tin thẻ. Không chuyển tiền chỉ vì bị thúc giục.
          Khi còn nghi ngờ, hãy tự liên hệ ngân hàng hoặc người thân qua kênh bạn đã biết.
        </p>
      </section>

      <section aria-labelledby="service-title">
        <div className="mb-4">
          <h2 id="service-title" className="section-title">Bạn cần kiểm tra điều gì?</h2>
          <p className="section-description">Chọn một chức năng để bắt đầu. Các nút được đặt tên rõ ràng để dễ sử dụng.</p>
        </div>

        <div className="service-grid">
          {SERVICES.map((service) => (
            <Link key={service.href} href={service.href} className="service-card">
              <span className="service-card-mark" aria-hidden="true">{service.mark}</span>
              <span className="service-card-title">{service.title}</span>
              <span className="service-card-description">{service.description}</span>
              <span className="service-card-action">{service.action} <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="card mt-7" aria-labelledby="how-title">
        <h2 id="how-title" className="section-title">Cách sử dụng</h2>
        <ol className="mt-4 grid gap-4 md:grid-cols-3">
          <li className="flex gap-3">
            <span className="service-card-mark shrink-0">1</span>
            <div><h3 className="font-bold">Chọn nội dung</h3><p className="text-sm text-slate-600">Dán tin nhắn, đường link hoặc tải ảnh cần kiểm tra.</p></div>
          </li>
          <li className="flex gap-3">
            <span className="service-card-mark shrink-0">2</span>
            <div><h3 className="font-bold">Xem dấu hiệu</h3><p className="text-sm text-slate-600">Đọc mức độ rủi ro, lý do và hành động đề xuất.</p></div>
          </li>
          <li className="flex gap-3">
            <span className="service-card-mark shrink-0">3</span>
            <div><h3 className="font-bold">Xác minh độc lập</h3><p className="text-sm text-slate-600">Liên hệ đơn vị chính thức hoặc nhờ người thân kiểm tra.</p></div>
          </li>
        </ol>
      </section>
    </div>
  );
}
