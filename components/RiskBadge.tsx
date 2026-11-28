import type { RiskLevel } from "@/lib/ai/schema";

const MAP: Record<RiskLevel, { icon: string; label: string; cls: string; advice: string }> = {
  safe: {
    icon: "✓",
    label: "An toàn",
    cls: "risk-safe",
    advice: "Vẫn cần xác minh qua kênh chính thức trước khi giao dịch.",
  },
  suspicious: {
    icon: "!",
    label: "Nghi ngờ",
    cls: "risk-warning",
    advice: "Tạm dừng thao tác và kiểm tra kỹ thông tin.",
  },
  dangerous: {
    icon: "×",
    label: "Nguy hiểm",
    cls: "risk-danger",
    advice: "Không chuyển tiền, không mở link và không cung cấp thông tin.",
  },
};

export default function RiskBadge({ level }: { level: RiskLevel }) {
  const item = MAP[level];
  return (
    <div className={`risk-panel ${item.cls}`} role="status">
      <span className="risk-icon" aria-hidden="true">{item.icon}</span>
      <span className="min-w-0">
        <span className="block text-lg font-extrabold">{item.label}</span>
        <span className="mt-1 block text-sm font-medium">{item.advice}</span>
      </span>
    </div>
  );
}
