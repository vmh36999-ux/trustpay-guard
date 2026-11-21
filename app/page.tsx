import Link from "next/link";

const items = [
  { href: "/scan", icon: "💬", title: "Kiểm tra tin nhắn / link", desc: "Dán tin nhắn, link hoặc ảnh chụp màn hình" },
  { href: "/bill", icon: "🧾", title: "Kiểm tra bill chuyển khoản", desc: "Dành cho người bán: bill này có đáng ngờ không?" },
  { href: "/lookup", icon: "🔎", title: "Tra số tài khoản / SĐT", desc: "Xem cộng đồng đã báo cáo chưa" },
  { href: "/family", icon: "👨‍👩‍👧", title: "Nhờ người thân xác nhận", desc: "Gửi link cho con cháu xem trước khi chuyển tiền" },
];

export default function Home() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Kiểm tra trước khi tin, trước khi chuyển</h1>
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="card flex items-center gap-4 hover:bg-slate-50">
          <span className="text-4xl" aria-hidden>{i.icon}</span>
          <span><span className="block text-xl font-bold">{i.title}</span><span className="text-slate-600">{i.desc}</span></span>
        </Link>
      ))}
      <p className="text-sm text-slate-500">TODO(P11): thêm liên kết tải mẫu demo trong thư mục /samples cho giám khảo.</p>
    </div>
  );
}
