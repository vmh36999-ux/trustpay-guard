import type { RiskLevel } from "@/lib/ai/schema";

const MAP: Record<RiskLevel, { icon: string; label: string; cls: string }> = {
  safe: { icon: "🟢", label: "An toàn", cls: "bg-safe-bg text-safe border-safe" },
  suspicious: { icon: "🟡", label: "Nghi ngờ", cls: "bg-warn-bg text-warn border-warn" },
  dangerous: { icon: "🔴", label: "Nguy hiểm", cls: "bg-danger-bg text-danger border-danger" },
};

export default function RiskBadge({ level }: { level: RiskLevel }) {
  const m = MAP[level];
  return (
    <div className={`flex items-center gap-3 rounded-2xl border-2 p-4 text-2xl font-bold ${m.cls}`} role="status">
      <span aria-hidden>{m.icon}</span>
      <span>{m.label}</span>
    </div>
  );
}
