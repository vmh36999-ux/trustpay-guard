"use client";
import { useState } from "react";
import ResultCard from "@/components/ResultCard";
import ImageUpload from "@/components/ImageUpload";
import { useAnalyze } from "@/lib/useAnalyze";

export default function BillPage() {
  const [img, setImg] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const { loading, error, data, run } = useAnalyze("/api/bill");

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Kiểm tra bill chuyển khoản</h1>
      <p className="text-slate-600">Tải ảnh bill khách gửi. AI chỉ phát hiện dấu hiệu bất thường; cách chắc chắn nhất vẫn là kiểm tra số dư trong app ngân hàng của bạn.</p>
      <ImageUpload label="📷 Tải ảnh bill" onReady={(b, p) => { setImg(b); setPreview(p); setChecked(false); }} />
      {preview && <img src={preview} alt="Bill đã chọn" className="max-h-64 rounded-xl border" />}
      <button className="btn-primary w-full" disabled={loading || !img} onClick={() => run({ imageBase64: img })}>
        {loading ? "AI đang kiểm tra…" : "Kiểm tra bill"}
      </button>
      {error && <p className="rounded-xl bg-danger-bg p-3 text-danger">{error}</p>}
      {data && (
        <>
          <ResultCard r={data.result} aiFailed={data.aiFailed} />
          <label className="card flex items-center gap-3">
            <input type="checkbox" className="h-6 w-6" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            Tôi đã mở app ngân hàng và thấy tiền thực sự đã vào tài khoản
          </label>
          {/* TODO(P5): hiển thị rõ các điểm bất thường theo từng trường extracted */}
        </>
      )}
    </div>
  );
}
