"use client";
import { useState } from "react";
import ResultCard from "@/components/ResultCard";
import ImageUpload from "@/components/ImageUpload";
import { useAnalyze } from "@/lib/useAnalyze";

// TODO(P4): nạp mẫu từ /samples/messages.json
const DEMO = "[NGÂN HÀNG] Tài khoản của quý khách sẽ bị khóa trong 2 giờ do chưa cập nhật sinh trắc học. Truy cập http://vcb-xacthuc.top để cập nhật ngay.";

export default function ScanPage() {
  const [text, setText] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const { loading, error, data, run } = useAnalyze("/api/scan");

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Kiểm tra tin nhắn / link</h1>
      <textarea className="input min-h-[160px]" placeholder="Dán tin nhắn hoặc link đáng ngờ vào đây…" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-3">
        <ImageUpload onReady={(b, p) => { setImg(b); setPreview(p); }} />
        <button className="btn-ghost" onClick={() => setText(DEMO)}>Dùng mẫu demo</button>
      </div>
      {preview && <img src={preview} alt="Ảnh đã chọn" className="max-h-48 rounded-xl border" />}
      <button className="btn-primary w-full" disabled={loading || (!text && !img)} onClick={() => run({ text: text || undefined, imageBase64: img ?? undefined })}>
        {loading ? "AI đang kiểm tra…" : "Kiểm tra ngay"}
      </button>
      {error && <p className="rounded-xl bg-danger-bg p-3 text-danger">{error}</p>}
      {data && <ResultCard r={data.result} aiFailed={data.aiFailed} />}
    </div>
  );
}
