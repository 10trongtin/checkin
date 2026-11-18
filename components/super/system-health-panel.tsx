"use client";

import { useCallback, useEffect, useState } from "react";

interface HealthReport {
  checkedAt: string;
  overallStatus: "OK" | "DEGRADED" | "DOWN";
  services: Array<{
    key: string;
    label: string;
    status: "OK" | "SLOW" | "DOWN" | "NOT_CONFIGURED";
    statusLabel: string;
    latencyMs: number | null;
    detail: string;
  }>;
  database: {
    sizeFormatted: string;
    activeConnections: number;
    maxConnections: number;
    slowQueriesCount: number;
    topTables: Array<{
      tableName: string;
      sizeFormatted: string;
      rowEstimate: number;
    }>;
  };
  jobsAndEmail24h: {
    jobsQueued: number;
    jobsRunning: number;
    jobsDone: number;
    jobsFailed: number;
    emailSent24h: number;
    emailFailed24h: number;
    recentFailedJobs: Array<{
      id: string;
      type: string;
      attempts: number;
      lastError: string | null;
      createdAt: string;
    }>;
  };
  uptime30d: {
    averagePercent: number;
    incidentDays: number;
    days: Array<{ date: string; uptimePercent: number; status: string }>;
  };
}

export function SystemHealthPanel() {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/super/health");
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Lỗi kiểm tra sức khỏe");
      setReport(json.data);
    } catch (e: any) {
      setError(e?.message || "Không thể tải dữ liệu sức khỏe hệ thống");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  async function handleRetry(jobId: string) {
    setRetryingId(jobId);
    try {
      const res = await fetch("/api/super/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      if (res.ok) {
        await loadHealth();
      }
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Trạng thái Sức khỏe Hệ thống (§28.7)
          </h3>
          {report && (
            <p className="text-xs text-slate-500">
              Cập nhật lúc {new Date(report.checkedAt).toLocaleString("vi-VN")} · Uptime 30 ngày:{" "}
              <span className="font-semibold text-emerald-700">{report.uptime30d.averagePercent}%</span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={loadHealth}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {loading ? "Đang kiểm tra..." : "Kiểm tra lại"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {report && (
        <>
          {/* 6 Service Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {report.services.map((svc) => {
              const badgeCls =
                svc.status === "OK"
                  ? "bg-emerald-100 text-emerald-700"
                  : svc.status === "SLOW"
                    ? "bg-amber-100 text-amber-800"
                    : svc.status === "DOWN"
                      ? "bg-rose-100 text-rose-700"
                      : "bg-slate-100 text-slate-600";
              return (
                <div key={svc.key} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{svc.label}</span>
                    <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                      {svc.statusLabel}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {svc.detail}
                    {svc.latencyMs !== null ? ` · ${svc.latencyMs}ms` : ""}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 3 Detail Blocks */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Block 1: Database */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="text-xs font-bold uppercase text-slate-700">Cơ sở dữ liệu</div>
              <div className="text-xs text-slate-600 space-y-1">
                <div>Dung lượng: <strong>{report.database.sizeFormatted}</strong></div>
                <div>
                  Kết nối: <strong>{report.database.activeConnections}/{report.database.maxConnections}</strong>
                </div>
                <div>Slow query (&gt;1s): <strong>{report.database.slowQueriesCount}</strong></div>
              </div>
              <div className="pt-1 border-t border-slate-200">
                <div className="text-[11px] font-semibold text-slate-600 mb-1">Top 5 bảng lớn nhất</div>
                {report.database.topTables.map((t) => (
                  <div key={t.tableName} className="flex justify-between text-[11px] text-slate-600">
                    <span className="truncate">{t.tableName}</span>
                    <span>{t.sizeFormatted}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Block 2: Jobs & Email 24h */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="text-xs font-bold uppercase text-slate-700">Job &amp; Email (24h)</div>
              <div className="grid grid-cols-2 gap-1 text-xs text-slate-700">
                <div>Chờ (QUEUED): <strong>{report.jobsAndEmail24h.jobsQueued}</strong></div>
                <div>Xong (DONE): <strong>{report.jobsAndEmail24h.jobsDone}</strong></div>
                <div>Lỗi (FAILED): <strong className="text-rose-600">{report.jobsAndEmail24h.jobsFailed}</strong></div>
                <div>Email gửi/lỗi: <strong>{report.jobsAndEmail24h.emailSent24h}/{report.jobsAndEmail24h.emailFailed24h}</strong></div>
              </div>
              {report.jobsAndEmail24h.recentFailedJobs.length > 0 && (
                <div className="pt-1 border-t border-slate-200 space-y-1">
                  {report.jobsAndEmail24h.recentFailedJobs.slice(0, 3).map((j) => (
                    <div key={j.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-rose-700">{j.type}: {j.lastError || "Failed"}</span>
                      <button
                        type="button"
                        disabled={retryingId === j.id}
                        onClick={() => handleRetry(j.id)}
                        className="shrink-0 rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {retryingId === j.id ? "..." : "Retry"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Block 3: Uptime 30d */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="text-xs font-bold uppercase text-slate-700">Uptime 30 ngày</div>
              <div className="text-2xl font-bold text-emerald-700">
                {report.uptime30d.averagePercent}%
              </div>
              <div className="text-xs text-slate-600">
                Số ngày có sự cố ghi nhận: <strong>{report.uptime30d.incidentDays}</strong>
              </div>
              <div className="flex items-end gap-0.5 pt-2">
                {report.uptime30d.days.map((d) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.uptimePercent}%`}
                    className={`h-5 flex-1 rounded-sm ${
                      d.status === "OK" ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
