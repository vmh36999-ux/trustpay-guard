
"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { authHeader } from "@/lib/supabase/browser";

type Days = 7 | 30;

type DailyStats = {
  day: string;
  total: number;
  safe: number;
  suspicious: number;
  dangerous: number;
};

type TypeStats = {
  type: string;
  count: number;
};

type Stats = {
  days: number;
  total: number;
  safe: number;
  suspicious: number;
  dangerous: number;
  demoCount: number;
  hasDemoData: boolean;
  byDay: DailyStats[];
  byType: TypeStats[];
  truncated: boolean;
};

const SCAM_TYPE_LABELS: Record<string, string> = {
  impersonate_bank: "Giả danh ngân hàng",
  impersonate_police: "Giả danh công an",
  phishing: "Lừa đảo đánh cắp thông tin",
  fake_payment: "Giả mạo thanh toán",
  investment_scam: "Lừa đảo đầu tư",
  job_scam: "Lừa đảo việc làm",
  unknown: "Chưa phân loại",
};

const NUMBER_FORMATTER = new Intl.NumberFormat("vi-VN");

function formatNumber(value: number) {
  return NUMBER_FORMATTER.format(value);
}

function formatDay(value: string) {
  const parts = value.split("-");
  if (parts.length !== 3) return value;

  return `${parts[2]}/${parts[1]}`;
}

function getScamTypeLabel(type: string) {
  return SCAM_TYPE_LABELS[type] ?? "Loại lừa đảo khác";
}

function getApiError(payload: unknown) {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }

  return "Không thể tải dữ liệu Dashboard.";
}

function StatCard({
  label,
  value,
  description,
  valueClass = "text-gray-900",
}: {
  label: string;
  value: number;
  description: string;
  valueClass?: string;
}) {
  return (
    <div className="card min-w-0">
      <p className="text-base font-semibold text-gray-600">
        {label}
      </p>

      <p
        className={`mt-2 text-3xl font-bold tabular-nums ${valueClass}`}
      >
        {formatNumber(value)}
      </p>

      <p className="mt-1 text-sm text-gray-600">
        {description}
      </p>
    </div>
  );
}

export default function AdminPage() {
  const [days, setDays] = useState<Days>(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadStats() {
      setLoading(true);
      setError(null);

      try {
        const headers = await authHeader();

        const response = await fetch(
          `/api/admin/stats?days=${days}`,
          {
            method: "GET",
            headers,
            cache: "no-store",
            signal: controller.signal,
          },
        );

        const payload: unknown = await response
          .json()
          .catch(() => null);

        if (!active) return;

        if (!response.ok) {
          setStats(null);
          setError(getApiError(payload));
          return;
        }

        if (
          !payload ||
          typeof payload !== "object" ||
          !("byDay" in payload) ||
          !("byType" in payload)
        ) {
          setStats(null);
          setError("Dữ liệu Dashboard không hợp lệ.");
          return;
        }

        setStats(payload as Stats);
      } catch (err) {
        if (
          !active ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }

        setStats(null);
        setError(
          "Không thể kết nối máy chủ. Vui lòng thử lại.",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadStats();

    return () => {
      active = false;
      controller.abort();
    };
  }, [days, reloadCount]);

  const chartByType = (stats?.byType ?? []).map((item) => ({
    label: getScamTypeLabel(item.type),
    count: item.count,
  }));

  return (
    <div className="page-shell page-shell-wide space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-blue-700">
            TRUSTPAY GUARD · ADMIN
          </p>

          <h1 className="mt-1 text-2xl font-bold text-gray-900 sm:text-3xl">
            Dashboard quản trị
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Theo dõi xu hướng và tình hình phát hiện lừa đảo.
          </p>
        </div>

        <div
          className="flex rounded-lg border bg-white p-1"
          aria-label="Bộ lọc thời gian"
        >
          <button
            type="button"
            aria-pressed={days === 7}
            onClick={() => setDays(7)}
            className={`rounded-md px-4 py-2 text-sm font-semibold transition ${days === 7
                ? "bg-blue-600 text-white"
                : "text-gray-600 hover:bg-gray-100"
              }`}
          >
            7 ngày
          </button>

          <button
            type="button"
            aria-pressed={days === 30}
            onClick={() => setDays(30)}
            className={`rounded-md px-4 py-2 text-sm font-semibold transition ${days === 30
                ? "bg-blue-600 text-white"
                : "text-gray-600 hover:bg-gray-100"
              }`}
          >
            30 ngày
          </button>
        </div>
      </header>

      {/* Error state */}
      {error && (
        <section
          role="alert"
          className="card border border-red-200 bg-red-50"
        >
          <p className="font-semibold text-red-700">
            Không thể tải Dashboard
          </p>

          <p className="mt-1 text-sm text-red-700">
            {error}
          </p>

          <button
            type="button"
            onClick={() => setReloadCount((value) => value + 1)}
            className="mt-3 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
          >
            Thử lại
          </button>
        </section>
      )}

      {/* Loading state */}
      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="card py-10 text-center text-sm text-gray-500"
        >
          Đang tải thống kê {days} ngày...
        </div>
      )}

      {/* Dashboard content */}
      {!loading && !error && stats && (
        <>
          {/* Demo data notice */}
          {stats.hasDemoData && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="text-xl"
                >
                  ℹ️
                </span>

                <div>
                  <p className="font-semibold text-amber-900">
                    Dashboard đang chứa dữ liệu mô phỏng
                  </p>

                  <p className="mt-1 text-sm text-amber-800">
                    Có {formatNumber(stats.demoCount)} /{" "}
                    {formatNumber(stats.total)} lượt quét
                    là dữ liệu mẫu phục vụ demo và quay
                    video. Các số liệu này không đại diện
                    cho hoạt động quét thật của người dùng.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* KPI cards */}
          <section
            aria-label="Tổng quan thống kê"
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          >
            <StatCard
              label="Tổng lượt quét"
              value={stats.total}
              description={`Trong ${days} ngày`}
            />

            <StatCard
              label="An toàn"
              value={stats.safe}
              description="Được phân loại safe"
              valueClass="text-green-600"
            />

            <StatCard
              label="Nghi ngờ"
              value={stats.suspicious}
              description="Cần kiểm tra thêm"
              valueClass="text-amber-600"
            />

            <StatCard
              label="Nguy hiểm"
              value={stats.dangerous}
              description="Có nguy cơ cao"
              valueClass="text-red-600"
            />
          </section>

          {/* Daily trend */}
          <section className="card min-w-0">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-gray-900">
                Xu hướng lượt quét
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                Số lượt kiểm tra và mức rủi ro theo từng ngày.
              </p>
            </div>

            {stats.byDay.length === 0 ||
              stats.total === 0 ? (
              <div className="flex h-64 items-center justify-center text-sm text-gray-500">
                Chưa có dữ liệu trong khoảng thời gian này.
              </div>
            ) : (
              <div className="h-72 w-full sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={stats.byDay}
                    margin={{
                      top: 10,
                      right: 12,
                      left: -12,
                      bottom: 5,
                    }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e5e7eb"
                    />

                    <XAxis
                      dataKey="day"
                      tickFormatter={formatDay}
                      minTickGap={12}
                      tick={{ fontSize: 14 }}
                    />

                    <YAxis
                      allowDecimals={false}
                      width={38}
                      tick={{ fontSize: 14 }}
                    />

                    <Tooltip
                      labelFormatter={(label) =>
                        `Ngày ${formatDay(String(label))}`
                      }
                      formatter={(value, name) => [
                        formatNumber(Number(value)),
                        name,
                      ]}
                    />

                    <Legend
                      wrapperStyle={{
                        fontSize: 14,
                      }}
                    />

                    <Line
                      type="monotone"
                      dataKey="total"
                      name="Tổng lượt quét"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={false}
                    />

                    <Line
                      type="monotone"
                      dataKey="safe"
                      name="An toàn"
                      stroke="#16a34a"
                      strokeWidth={2}
                      dot={false}
                    />

                    <Line
                      type="monotone"
                      dataKey="suspicious"
                      name="Nghi ngờ"
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={false}
                    />

                    <Line
                      type="monotone"
                      dataKey="dangerous"
                      name="Nguy hiểm"
                      stroke="#dc2626"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {stats.byDay.length > 0 && (
              <details className="mt-4 rounded-xl border border-slate-200 p-4">
                <summary className="cursor-pointer font-semibold text-blue-800">Xem số liệu dạng bảng</summary>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <caption className="sr-only">Thống kê lượt quét theo ngày</caption>
                    <thead><tr className="border-b text-slate-600">
                      <th scope="col" className="p-2">Ngày</th>
                      <th scope="col" className="p-2">Tổng lượt</th>
                      <th scope="col" className="p-2">An toàn</th>
                      <th scope="col" className="p-2">Nghi ngờ</th>
                      <th scope="col" className="p-2">Nguy hiểm</th>
                    </tr></thead>
                    <tbody>{stats.byDay.map((item) => (
                      <tr key={item.day} className="border-b last:border-0">
                        <th scope="row" className="p-2 font-medium">{item.day}</th>
                        <td className="p-2 tabular-nums">{formatNumber(item.total)}</td>
                        <td className="p-2 tabular-nums">{formatNumber(item.safe)}</td>
                        <td className="p-2 tabular-nums">{formatNumber(item.suspicious)}</td>
                        <td className="p-2 tabular-nums">{formatNumber(item.dangerous)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            )}
          </section>

          {/* Scam type chart */}
          <section className="card min-w-0">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-gray-900">
                Phân loại kịch bản lừa đảo
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                Số lượt phát hiện theo từng loại kịch bản.
              </p>
            </div>

            {chartByType.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-sm text-gray-500">
                Chưa có dữ liệu phân loại lừa đảo.
              </div>
            ) : (
              <div className="h-72 w-full sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartByType}
                    margin={{
                      top: 10,
                      right: 12,
                      left: -12,
                      bottom: 55,
                    }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e5e7eb"
                    />

                    <XAxis
                      dataKey="label"
                      interval={0}
                      angle={-22}
                      textAnchor="end"
                      height={85}
                      tick={{
                        fontSize: 13,
                      }}
                    />

                    <YAxis
                      allowDecimals={false}
                      width={38}
                      tick={{
                        fontSize: 14,
                      }}
                    />

                    <Tooltip
                      formatter={(value) => [
                        formatNumber(Number(value)),
                        "Số lượt",
                      ]}
                    />

                    <Bar
                      dataKey="count"
                      name="Số lượt"
                      fill="#2563eb"
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {chartByType.length > 0 && (
              <details className="mt-4 rounded-xl border border-slate-200 p-4">
                <summary className="cursor-pointer font-semibold text-blue-800">Xem số liệu dạng bảng</summary>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-sm">
                    <caption className="sr-only">Số lượt theo loại kịch bản lừa đảo</caption>
                    <thead><tr className="border-b text-slate-600">
                      <th scope="col" className="p-2">Loại kịch bản</th>
                      <th scope="col" className="p-2">Số lượt</th>
                    </tr></thead>
                    <tbody>{chartByType.map((item) => (
                      <tr key={item.label} className="border-b last:border-0">
                        <th scope="row" className="p-2 font-medium">{item.label}</th>
                        <td className="p-2 tabular-nums">{formatNumber(item.count)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            )}
          </section>

          {/* Footer metadata */}
          <footer className="space-y-1 text-xs text-gray-500">
            <p>
              Khoảng thống kê: {days} ngày gần nhất.
            </p>

            {stats.truncated && (
              <p className="font-medium text-amber-700">
                Kết quả đã đạt giới hạn truy vấn 10.000 bản
                ghi. Số liệu có thể chưa bao gồm toàn bộ dữ liệu.
              </p>
            )}
          </footer>
        </>
      )}

      {!loading && !error && !stats && (
        <section className="card text-center text-sm text-gray-500">
          Không có dữ liệu Dashboard.
        </section>
      )}
    </div>
  );
}
