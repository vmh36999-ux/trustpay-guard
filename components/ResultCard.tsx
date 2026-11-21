"use client";
import { useState } from "react";
import Link from "next/link";
import type { Analysis } from "@/lib/ai/schema";
import RiskBadge from "./RiskBadge";
import SpeakButton from "./SpeakButton";

export default function ResultCard({ r, aiFailed }: { r: Analysis; aiFailed?: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function askFamily() {
    setBusy(true);
    try {
      const res = await fetch("/api/family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary: r.headline, risk_level: r.risk_level, reasons: r.reasons }),
      });
      const j = await res.json();
      if (j.link) {
        setLink(j.link);
        if (navigator.share) navigator.share({ title: "Nhờ bạn xem giúp", text: r.share_message, url: j.link }).catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  }

  const speakText = `${r.headline}. Vì sao: ${r.reasons.join(". ")}. Việc nên làm: ${r.actions.join(". ")}`;

  return (
    <section className="space-y-4" aria-live="polite">
      {aiFailed && <p className="rounded-xl bg-warn-bg p-3 text-warn">AI tạm thời bận, đây là kết quả sơ bộ từ quy tắc.</p>}
      <RiskBadge level={r.risk_level} />
      <p className="text-xl font-semibold">{r.headline}</p>

      <div className="card">
        <h2 className="mb-2 text-lg font-bold">Vì sao?</h2>
        <ul className="list-disc space-y-1 pl-5">{r.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>
      </div>

      <div className="card border-blue-300">
        <h2 className="mb-2 text-lg font-bold">Việc nên làm ngay</h2>
        <ol className="list-decimal space-y-1 pl-5">{r.actions.map((x, i) => <li key={i}>{x}</li>)}</ol>
      </div>

      {r.extracted && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">Thông tin AI đọc được từ ảnh</summary>
          <dl className="mt-2 grid grid-cols-2 gap-1 text-base">
            {Object.entries(r.extracted).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd>{v ?? "—"}</dd></div>
            ))}
          </dl>
        </details>
      )}

      <div className="flex flex-wrap gap-3">
        <SpeakButton text={speakText} />
        <button className="btn-primary" onClick={askFamily} disabled={busy}>👨‍👩‍👧 Nhờ người thân xem</button>
        <Link className="btn-ghost" href="/lookup">Tra / báo cáo số tài khoản</Link>
      </div>
      {link && <p className="break-all rounded-xl bg-blue-50 p-3 text-sm">Link đã tạo: <a className="underline" href={link}>{link}</a></p>}

      <p className="text-sm text-slate-500">{r.limitations} Độ tin cậy: {Math.round(r.confidence * 100)}%.</p>
    </section>
  );
}
