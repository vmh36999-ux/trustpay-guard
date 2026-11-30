"use client";

import { useState } from "react";
import ResultCard from "@/components/ResultCard";
import WebsiteFetchNotice from "@/components/WebsiteFetchNotice";
import PageHeader from "@/components/PageHeader";
import { useAnalyze } from "@/lib/useAnalyze";
import { authHeader } from "@/lib/supabase/browser";

type WebsiteFetchInfo = {
  status: "fetched" | "not_html" | "blocked" | "unavailable" | "too_large" | "http_error";
  host: string | null;
  finalHost: string | null;
  httpStatus: number | null;
  contentType: string | null;
  title: string | null;
  redirects: number;
};

type Extra = {
  reporters: number;
  lastReported: string | null;
  websiteFetch?: WebsiteFetchInfo | null;
};

export default function LookupPage() {
  const [type, setType] = useState<"account" | "phone" | "url">("account");
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [msgType, setMsgType] = useState<"success" | "error" | null>(null);
  const [reporting, setReporting] = useState(false);
  const { loading, error, data, run, reset } = useAnalyze<Extra>("/api/lookup");

  async function lookup() {
    setMsg(null);
    setMsgType(null);
    await run({ type, value: value.trim() });
  }

  async function report() {
    if (reporting || !data) return;
    setMsg(null);
    setMsgType(null);
    setReporting(true);
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({
          type,
          value: value.trim(),
          scam_type: data.result.scam_type ?? "other",
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(j.error ?? `Không báo cáo được (HTTP ${res.status})`);
        setMsgType("error");
        return;
      }
      setMsg("Cảm ơn bạn đã báo cáo!");
      setMsgType("success");
      await run({ type, value: value.trim() });
    } catch {
      console.warn("REPORT_REQUEST_FAILED");
      setMsg("Không thể kết nối dịch vụ báo cáo. Vui lòng thử lại.");
      setMsgType("error");
    } finally {
      setReporting(false);
    }
  }

  const lastReportedLabel = data?.lastReported
    ? new Date(data.lastReported).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  return (
    <div className="page-shell page-shell-narrow">
      <PageHeader
        eyebrow="DỮ LIỆU CỘNG ĐỒNG"
        title="Tra cứu thông tin đáng ngờ"
        description="Kiểm tra số tài khoản, số điện thoại hoặc đường link. Với đường link, hệ thống còn thử đọc HTML tĩnh trong giới hạn an toàn."
      />

      <section className="card space-y-4" aria-labelledby="lookup-form-title">
        <h2 id="lookup-form-title" className="section-title">Nhập thông tin cần tra cứu</h2>

        <div>
          <label htmlFor="lookup-type" className="field-label">Loại thông tin</label>
          <select
            id="lookup-type"
            className="input"
            value={type}
            disabled={loading}
            onChange={(e) => {
              reset();
              setType(e.target.value as typeof type);
              setMsg(null);
              setMsgType(null);
            }}
          >
            <option value="account">Số tài khoản ngân hàng</option>
            <option value="phone">Số điện thoại</option>
            <option value="url">Đường link hoặc tên miền</option>
          </select>
        </div>

        <div>
          <label htmlFor="lookup-value" className="field-label">Thông tin cần kiểm tra</label>
          <input
            id="lookup-value"
            className="input"
            type="text"
            inputMode={type === "account" || type === "phone" ? "numeric" : "url"}
            autoComplete="off"
            placeholder={type === "account" ? "Nhập số tài khoản" : type === "phone" ? "Nhập số điện thoại" : "Nhập đường link hoặc tên miền"}
            value={value}
            disabled={loading}
            onChange={(e) => { reset(); setValue(e.target.value); setMsg(null); setMsgType(null); }}
          />
          <p className="helper-text">Chỉ nhập thông tin cần thiết. Không nhập OTP, mật khẩu hoặc thông tin đăng nhập.</p>
          {type === "url" && (
            <p className="helper-text">Hệ thống chỉ đọc HTML tĩnh; không chạy JavaScript, không đăng nhập và không gửi biểu mẫu.</p>
          )}
        </div>

        <button type="button" className="btn-primary w-full" disabled={loading || value.trim().length < 3} onClick={lookup}>
          {loading ? "Đang tra cứu…" : "Tra cứu thông tin"}
        </button>
        {error && <p role="alert" className="alert alert-danger">{error}</p>}
      </section>

      {data && (
        <div className="mt-6 space-y-4" aria-live="polite">
          <section className="card space-y-2" aria-labelledby="community-count-title">
            <h2 id="community-count-title" className="section-title">Thông tin từ cộng đồng</h2>
            <p className="text-2xl font-extrabold tabular-nums">{data.reporters} lượt báo cáo</p>
            {data.reporters === 0 ? (
              <p className="alert alert-warning">Chưa có báo cáo nào được ghi nhận. Điều này không đồng nghĩa đối tượng an toàn.</p>
            ) : lastReportedLabel ? (
              <p className="text-sm text-slate-600">Báo cáo gần nhất: {lastReportedLabel}</p>
            ) : null}
          </section>

          {data.websiteFetch && <WebsiteFetchNotice websiteFetch={data.websiteFetch} />}

          <ResultCard r={data.result} aiFailed={data.aiFailed} />

          <section className="card space-y-3">
            <div>
              <h2 className="font-bold text-slate-900">Đóng góp thông tin cộng đồng</h2>
              <p className="helper-text">Chỉ báo cáo khi bạn có căn cứ hợp lý cho rằng thông tin này liên quan đến lừa đảo.</p>
            </div>
            <button className="btn-ghost w-full" disabled={reporting || loading} onClick={report}>
              {reporting ? "Đang gửi báo cáo…" : "Báo cáo thông tin này"}
            </button>
            {msg && <p role="status" className={`alert ${msgType === "success" ? "alert-success" : "alert-danger"}`}>{msg}</p>}
          </section>
        </div>
      )}
    </div>
  );
}