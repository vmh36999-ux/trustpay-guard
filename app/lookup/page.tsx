"use client";

import { useState } from "react";
import ResultCard from "@/components/ResultCard";
import { useAnalyze } from "@/lib/useAnalyze";
import { authHeader } from "@/lib/supabase/browser";

type Extra = {
  reporters: number;
  lastReported: string | null;
};

export default function LookupPage() {
  const [type, setType] = useState<
    "account" | "phone" | "url"
  >("account");

  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [msgType, setMsgType] = useState<
    "success" | "error" | null
  >(null);
  const [reporting, setReporting] = useState(false);

  const { loading, error, data, run } =
    useAnalyze<Extra>("/api/lookup");

  async function lookup() {
    setMsg(null);
    setMsgType(null);

    await run({
      type,
      value: value.trim(),
    });
  }

  async function report() {
    if (reporting || !data) return;

    setMsg(null);
    setMsgType(null);
    setReporting(true);

    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await authHeader()),
        },
        body: JSON.stringify({
          type,
          value: value.trim(),
          scam_type: data.result.scam_type ?? "other",
        }),
      });

      const j = await res.json().catch(() => ({}));

      if (!res.ok) {
        setMsg(
          j.error ?? `Không báo cáo được (HTTP ${res.status})`,
        );
        setMsgType("error");
        return;
      }

      setMsg("Cảm ơn bạn đã báo cáo!");
      setMsgType("success");

      // Tra cứu lại để cập nhật số lượng reporter
      // và thời điểm báo cáo mới nhất.
      await run({
        type,
        value: value.trim(),
      });
    } catch (error) {
      console.error("REPORT_REQUEST_FAILED", error);

      setMsg(
        "Không thể kết nối dịch vụ báo cáo. Vui lòng thử lại.",
      );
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
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">
        Tra số tài khoản / SĐT / link
      </h1>

      <select
        className="input"
        value={type}
        onChange={(e) => {
          setType(e.target.value as typeof type);
          setMsg(null);
          setMsgType(null);
        }}
      >
        <option value="account">Số tài khoản</option>
        <option value="phone">Số điện thoại</option>
        <option value="url">Đường link / tên miền</option>
      </select>

      <input
        className="input"
        placeholder="Nhập giá trị cần tra…"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setMsg(null);
          setMsgType(null);
        }}
      />

      <button
        className="btn-primary w-full"
        disabled={loading || value.trim().length < 3}
        onClick={lookup}
      >
        {loading ? "Đang tra…" : "Tra cứu"}
      </button>

      {error && (
        <p className="rounded-xl bg-danger-bg p-3 text-danger">
          {error}
        </p>
      )}

      {data && (
        <>
          <div className="card space-y-2">
            <p className="text-lg">
              Số người đã báo cáo:{" "}
              <b>{data.reporters}</b>
            </p>

            {data.reporters === 0 ? (
              <p className="text-sm text-amber-700">
                Chưa có báo cáo nào được ghi nhận.
                Điều này không đồng nghĩa đối tượng an toàn.
              </p>
            ) : (
              <>
                {lastReportedLabel && (
                  <p className="text-sm text-slate-600">
                    Báo cáo gần nhất: {lastReportedLabel}
                  </p>
                )}
              </>
            )}
          </div>

          <ResultCard
            r={data.result}
            aiFailed={data.aiFailed}
          />

          <button
            className="btn-ghost"
            disabled={reporting || loading}
            onClick={report}
          >
            {reporting
              ? "Đang gửi báo cáo…"
              : "🚩 Báo cáo đối tượng này"}
          </button>

          {msg && (
            <p
              role="status"
              aria-live="polite"
              className={
                msgType === "success"
                  ? "rounded-xl bg-green-100 p-3 text-green-800"
                  : "rounded-xl bg-danger-bg p-3 text-danger"
              }
            >
              {msg}
            </p>
          )}
        </>
      )}
    </div>
  );
}