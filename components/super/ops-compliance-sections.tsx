"use client";

import React, { useCallback, useEffect, useState } from "react";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { SystemHealthPanel } from "@/components/super/system-health-panel";
import { ComplianceU7Panels } from "@/components/super/compliance-u7-panels";

export function OpsSection({
  onFeedback,
}: {
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [ops, setOps] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [jobStatus, setJobStatus] = useState("");
  const [jobType, setJobType] = useState("");
  const [emailKind, setEmailKind] = useState("");
  const [emailStatus, setEmailStatus] = useState("");
  const [incidents, setIncidents] = useState<any[]>([]);
  const [incImpact, setIncImpact] = useState("");
  const [incCause, setIncCause] = useState("");
  const [incResolution, setIncResolution] = useState("");
  const [savingInc, setSavingInc] = useState(false);

  const loadOps = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (jobStatus) qs.set("jobStatus", jobStatus);
      if (jobType) qs.set("jobType", jobType);
      if (emailKind) qs.set("emailKind", emailKind);
      if (emailStatus) qs.set("emailStatus", emailStatus);
      const [res, incRes] = await Promise.all([
        fetch(`/api/super/ops?${qs.toString()}`),
        fetch("/api/super/incidents"),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải dữ liệu giám sát");
      setOps(json);
      if (incRes.ok) {
        const incJson = await incRes.json();
        setIncidents(incJson.incidents || []);
      }
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [jobStatus, jobType, emailKind, emailStatus, onFeedback]);

  async function handleAddIncident(e: React.FormEvent) {
    e.preventDefault();
    setSavingInc(true);
    try {
      const res = await fetch("/api/super/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          impact: incImpact,
          rootCause: incCause,
          resolution: incResolution,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi ghi nhật ký sự cố");
      setIncImpact("");
      setIncCause("");
      setIncResolution("");
      onFeedback({ type: "ok", message: "Đã ghi nhận sự cố vào nhật ký bất biến." });
      await loadOps();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setSavingInc(false);
    }
  }

  useEffect(() => {
    loadOps();
  }, [loadOps]);

  async function handleOpsAction(payload: Record<string, any>, successMsg: string) {
    try {
      const res = await fetch("/api/super/ops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Thao tác thất bại");
      onFeedback({ type: "ok", message: successMsg });
      await loadOps();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  const cron = ops?.cronHealth || {};
  const js = ops?.jobStats || {};
  const es = ops?.emailSummary || {};
  const tables = ops?.storageAndDb?.tables || {};

  return (
    <div className="space-y-6 text-xs">
      <SystemHealthPanel />
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">6. Giám sát &amp; Vận hành hệ thống</h2>
          <p className="text-slate-500">
            Chỉ giám sát sức khoẻ, hàng đợi jobs, email, webhook — không chỉnh sửa dữ liệu nghiệp vụ của tổ chức.
          </p>
        </div>
        <div className="space-x-2">
          <button
            type="button"
            onClick={() =>
              handleOpsAction({ action: "purge-failed-jobs", daysOld: 7 }, "Đã dọn các job lỗi cũ (>7 ngày).")
            }
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold hover:bg-slate-50 cursor-pointer"
          >
            Dọn job lỗi &gt;7 ngày
          </button>
          <button
            type="button"
            onClick={loadOps}
            disabled={loading}
            className="px-3 py-2 rounded-xl text-white font-bold cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            Làm mới
          </button>
        </div>
      </div>

      {/* Health Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="font-bold text-slate-500 uppercase text-[11px]">Cron Jobs Health</div>
          <div className="text-sm font-bold text-slate-900">
            Trạng thái: {cron.lastStatus || "Chưa có"}
          </div>
          <div className="text-slate-600">
            Chạy gần nhất: {cron.lastRunAt ? formatVietnamTimestamp(cron.lastRunAt) : "—"}
          </div>
          {cron.lastError && <div className="text-rose-600 font-medium">{cron.lastError}</div>}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="font-bold text-slate-500 uppercase text-[11px]">Email hệ thống &amp; Tenant</div>
          <div className="text-sm font-bold text-slate-900">
            24h: {es.sent24h ?? 0} gửi thành công ·{" "}
            <span className={es.failed24h > 0 ? "text-rose-600" : ""}>{es.failed24h ?? 0} lỗi</span>
          </div>
          <div className="text-slate-600">
            7 ngày: {es.sent7d ?? 0} thành công · {es.failed7d ?? 0} lỗi · Hệ thống: {es.systemSent24h ?? 0} · Sự kiện: {es.eventSent24h ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">
            Bounce 24h: {es.bounced24h ?? 0} · Unknown 24h: {es.unknown24h ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="font-bold text-slate-500 uppercase text-[11px]">DB &amp; Storage Usage</div>
          <div className="text-slate-800">
            Tenants: <strong>{tables.tenants_count ?? 0}</strong> · Events:{" "}
            <strong>{tables.events_count ?? 0}</strong> · Regs:{" "}
            <strong>{tables.registrations_count ?? 0}</strong>
          </div>
          <div className="text-slate-600">
            Thiệp lưu Storage: <strong>{ops?.storageAndDb?.invitationCardsStored ?? 0}</strong> · Audit rows:{" "}
            <strong>{tables.audit_logs_count ?? 0}</strong>
          </div>
        </div>
      </div>

      {/* Queue Jobs Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Hàng đợi Jobs (Chờ: {js.queued ?? 0} · Đang chạy: {js.running ?? 0} · Lỗi: {js.failed ?? 0} ·
            Quá hạn &gt;15p: {js.overdue ?? 0})
          </h3>
          <div className="flex gap-2">
            <select
              value={jobStatus}
              onChange={(e) => setJobStatus(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Mọi trạng thái</option>
              <option value="QUEUED">QUEUED</option>
              <option value="RUNNING">RUNNING</option>
              <option value="FAILED">FAILED</option>
              <option value="SUCCEEDED">SUCCEEDED</option>
            </select>
            <select
              value={jobType}
              onChange={(e) => setJobType(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Mọi loại job</option>
              <option value="RENDER_CARD">RENDER_CARD</option>
              <option value="SEND_EMAIL">SEND_EMAIL</option>
              <option value="SEND_REMINDER">SEND_REMINDER</option>
              <option value="INTEGRATION_WEBHOOK">INTEGRATION_WEBHOOK</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-2.5 px-3">Loại / Tổ chức</th>
                <th className="py-2.5 px-3">Trạng thái</th>
                <th className="py-2.5 px-3">Lần thử</th>
                <th className="py-2.5 px-3">Lỗi gần nhất (đã che PII)</th>
                <th className="py-2.5 px-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ops?.jobs || []).map((j: any) => (
                <tr key={j.id}>
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-800">{j.type}</div>
                    <div className="text-[11px] text-slate-500">{j.tenantName || "Hệ thống"}</div>
                  </td>
                  <td className="py-2.5 px-3 font-bold">{j.status}</td>
                  <td className="py-2.5 px-3">{j.attempts}</td>
                  <td className="py-2.5 px-3 text-rose-700 max-w-xs truncate">{j.lastError || "—"}</td>
                  <td className="py-2.5 px-3 text-right">
                    {j.status === "FAILED" && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOpsAction({ action: "retry-job", jobId: j.id }, "Đã đưa job về hàng đợi QUEUED.")
                        }
                        className="px-2.5 py-1 rounded-lg border border-blue-200 text-blue-900 font-bold hover:bg-blue-50 cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Email & Webhook Failures */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Lỗi gửi Email gần đây (7 ngày, đã che PII)</h3>
          {(ops?.emailErrors || []).length === 0 ? (
            <p className="text-slate-500">Không ghi nhận lỗi gửi email trong 7 ngày.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {ops.emailErrors.map((e: any) => (
                <div key={e.id} className="p-2 rounded-lg bg-rose-50/50 border border-rose-100">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>
                      {e.tenantName || "Hệ thống"} · {e.type} ({e.sentBy || "SYSTEM"})
                    </span>
                    <span className="text-slate-500">{formatVietnamTimestamp(e.createdAt)}</span>
                  </div>
                  <div className="text-rose-700 mt-0.5">{e.errorMessage || "Unknown error"}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Webhook thất bại (Retry thủ công)</h3>
          {(ops?.webhookFailures || []).length === 0 ? (
            <p className="text-slate-500">Không có webhook thất bại.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {ops.webhookFailures.map((w: any) => (
                <div
                  key={w.id}
                  className="p-2 rounded-lg border border-slate-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 truncate">
                      {w.tenantName} · {w.eventKind} (Thử {w.attempts} lần)
                    </div>
                    <div className="text-rose-700 truncate">{w.lastError || "Thất bại"}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleOpsAction(
                        { action: "retry-webhook", deliveryId: w.id },
                        "Đã lên lịch gửi lại Webhook."
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-300 font-bold shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nhật ký Email hợp nhất (Hệ thống + Sự kiện — E-25, §28.12) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Nhật ký gửi Email hợp nhất (Hệ thống &amp; Sự kiện — đã che PII)
            </h3>
            <p className="text-[11px] text-slate-500">
              Gộp nhật ký thư hệ thống và thư sự kiện, hiển thị phân loại, đường gửi và lý do dự phòng (không hiển thị địa chỉ người nhận).
            </p>
          </div>
          <div className="flex gap-2">
            <select
              aria-label="Lọc loại email"
              value={emailKind}
              onChange={(e) => setEmailKind(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Tất cả loại thư</option>
              <option value="SYSTEM_CRITICAL">SYSTEM_CRITICAL</option>
              <option value="SYSTEM_NOTICE">SYSTEM_NOTICE</option>
              <option value="EVENT">EVENT</option>
            </select>
            <select
              aria-label="Lọc trạng thái email"
              value={emailStatus}
              onChange={(e) => setEmailStatus(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Mọi trạng thái</option>
              <option value="SENT">SENT</option>
              <option value="QUEUED">QUEUED</option>
              <option value="UNKNOWN">UNKNOWN</option>
              <option value="FAILED">FAILED</option>
              <option value="BOUNCED">BOUNCED</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-2 px-3">Loại</th>
                <th className="py-2 px-3">Tổ chức / Mẫu</th>
                <th className="py-2 px-3">Đường gửi</th>
                <th className="py-2 px-3">Trạng thái</th>
                <th className="py-2 px-3">Lý do / Lỗi (đã che PII)</th>
                <th className="py-2 px-3">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ops?.unifiedEmailLogs || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 px-3 text-slate-500">
                    Chưa có nhật ký gửi email phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                ops.unifiedEmailLogs.map((log: any) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3 font-mono font-bold text-[11px]">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded ${
                          log.kind === "SYSTEM_CRITICAL"
                            ? "bg-purple-100 text-purple-900"
                            : log.kind === "SYSTEM_NOTICE"
                              ? "bg-blue-100 text-blue-900"
                              : "bg-slate-100 text-slate-800"
                        }`}
                      >
                        {log.kind}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-800">{log.tenantName}</div>
                      <div className="text-[11px] text-slate-500">{log.typeOrTemplate}</div>
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-slate-700">{log.route}</td>
                    <td className="py-2 px-3 font-bold">
                      <span
                        className={
                          log.status === "FAILED" || log.status === "BOUNCED"
                            ? "text-rose-700"
                            : log.status === "UNKNOWN"
                              ? "text-amber-700"
                              : "text-emerald-700"
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600 max-w-xs truncate">
                      {log.fallbackReason ? `[${log.fallbackReason}] ` : ""}
                      {log.errorMessage || "—"}
                    </td>
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                      {formatVietnamTimestamp(log.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tạm dừng gửi email theo tổ chức không khoá tài khoản (C.9) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Kiểm soát gửi Email sự kiện theo tổ chức (Không khoá tài khoản)
          </h3>
          <p className="text-[11px] text-slate-500">
            Tạm dừng gửi thư sự kiện khi tổ chức bị phản ánh thư rác hoặc gửi sai mẫu — vẫn giữ quyền đăng nhập và quản lý sự kiện bình thường.
          </p>
        </div>
        <div className="overflow-x-auto max-h-56 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-2 px-3">Tổ chức</th>
                <th className="py-2 px-3">Trạng thái gửi email sự kiện</th>
                <th className="py-2 px-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ops?.tenantEmailControls || []).map((t: any) => (
                <tr key={t.tenantId}>
                  <td className="py-2 px-3 font-bold text-slate-800">
                    {t.tenantName} <span className="font-mono text-slate-400">({t.slug})</span>
                  </td>
                  <td className="py-2 px-3">
                    {t.emailSendingEnabled ? (
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                        Đang cho phép gửi
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                        Đang tạm dừng
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        handleOpsAction(
                          {
                            action: "toggle-tenant-email-sending",
                            tenantId: t.tenantId,
                            enabled: !t.emailSendingEnabled,
                          },
                          t.emailSendingEnabled
                            ? `Đã tạm dừng gửi email sự kiện cho ${t.tenantName}.`
                            : `Đã mở lại gửi email sự kiện cho ${t.tenantName}.`
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                        t.emailSendingEnabled
                          ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                          : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {t.emailSendingEnabled ? "Tạm dừng gửi email" : "Mở lại gửi email"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Nhật ký sự cố (§28.6 bước 6, Nhóm 6) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Nhật ký sự cố (Ghi nhận thủ công)</h3>
          <p className="text-[11px] text-slate-500">
            Ghi lại thời điểm, phạm vi ảnh hưởng, nguyên nhân gốc rễ và cách khắc phục sau khi xử lý sự cố.
          </p>
        </div>
        <form onSubmit={handleAddIncident} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={incImpact}
            onChange={(e) => setIncImpact(e.target.value)}
            placeholder="Ảnh hưởng gì? *"
            className="h-9 px-3 rounded-lg border border-slate-300"
          />
          <input
            type="text"
            required
            value={incCause}
            onChange={(e) => setIncCause(e.target.value)}
            placeholder="Nguyên nhân? *"
            className="h-9 px-3 rounded-lg border border-slate-300"
          />
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={incResolution}
              onChange={(e) => setIncResolution(e.target.value)}
              placeholder="Cách sửa? *"
              className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
            />
            <button
              type="submit"
              disabled={savingInc}
              className="px-4 h-9 rounded-lg text-white font-bold cursor-pointer disabled:opacity-50 shrink-0"
              style={{ backgroundColor: "#0A2969" }}
            >
              {savingInc ? "Đang lưu…" : "Ghi nhật ký"}
            </button>
          </div>
        </form>
        {incidents.length === 0 ? (
          <p className="text-slate-500">Chưa có sự cố nào được ghi nhận.</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                <div className="flex justify-between font-bold text-slate-800">
                  <span>{formatVietnamTimestamp(inc.occurredAt)}</span>
                  <span className="text-slate-500">{inc.actorName}</span>
                </div>
                <div><strong>Ảnh hưởng:</strong> {inc.impact}</div>
                <div><strong>Nguyên nhân:</strong> {inc.rootCause}</div>
                <div><strong>Cách sửa:</strong> {inc.resolution}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ComplianceSection({
  tenants,
  onFeedback,
}: {
  tenants: Array<{ id: string; name: string; slug: string; status: string }>;
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loginHist, setLoginHist] = useState<any[]>([]);
  const [loginFilter, setLoginFilter] = useState<"ALL" | "true" | "false">("ALL");
  const [dataReqs, setDataReqs] = useState<any[]>([]);
  const [reqTenantId, setReqTenantId] = useState("");
  const [reqType, setReqType] = useState<"EXPORT" | "DELETE">("EXPORT");
  const [reqReason, setReqReason] = useState("");
  const [eraseTenantId, setEraseTenantId] = useState("");
  const [confirmSlug, setConfirmSlug] = useState("");
  const [eraseReason, setEraseReason] = useState("");
  const [erasing, setErasing] = useState(false);
  const [lockdownState, setLockdownState] = useState<{
    enabled: boolean;
    reason: string | null;
    updatedAt: string | null;
  }>({ enabled: false, reason: null, updatedAt: null });
  const [lockdownReason, setLockdownReason] = useState("");
  const [togglingLockdown, setTogglingLockdown] = useState(false);

  const loadCompliance = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ pageSize: "30" });
      if (loginFilter !== "ALL") qs.set("success", loginFilter);
      const [compRes, lhRes, drRes, ldRes] = await Promise.all([
        fetch("/api/super/compliance"),
        fetch(`/api/super/login-history?${qs.toString()}`),
        fetch("/api/super/data-requests"),
        fetch("/api/super/lockdown"),
      ]);
      const [compJson, lhJson, drJson, ldJson] = await Promise.all([
        compRes.json(),
        lhRes.json(),
        drRes.json(),
        ldRes.json(),
      ]);
      if (compRes.ok) setData(compJson);
      if (lhRes.ok) setLoginHist(lhJson.items || []);
      if (drRes.ok) setDataReqs(drJson.requests || []);
      if (ldRes.ok) setLockdownState(ldJson);
    } catch {
      // ignore
    }
  }, [loginFilter]);

  async function handleToggleLockdown(nextEnabled: boolean) {
    setTogglingLockdown(true);
    try {
      const res = await fetch("/api/super/lockdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled, reason: lockdownReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi cập nhật khoá khẩn cấp");
      setLockdownReason("");
      onFeedback({ type: "ok", message: json.message });
      await loadCompliance();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setTogglingLockdown(false);
    }
  }

  useEffect(() => {
    loadCompliance();
  }, [loadCompliance]);

  async function handleCreateDataRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!reqTenantId) return;
    try {
      const res = await fetch(`/api/super/tenants/${reqTenantId}/data-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: reqType, reason: reqReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tạo yêu cầu dữ liệu");
      setReqTenantId("");
      setReqReason("");
      onFeedback({ type: "ok", message: `Đã ghi nhận yêu cầu ${reqType} dữ liệu theo Luật 91/2025.` });
      await loadCompliance();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleExecuteDataRequest(reqItem: any, action: "APPROVE" | "REJECT" | "EXECUTE") {
    let confirmSlugInput = "";
    if (action === "EXECUTE" && reqItem.type === "DELETE") {
      const entered = window.prompt(
        `Nhập chính xác slug "${reqItem.tenantSlug}" để xác nhận xoá dữ liệu PDPL:`
      );
      if (!entered) return;
      confirmSlugInput = entered;
    }
    try {
      const res = await fetch("/api/super/data-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: reqItem.id, action, confirmSlug: confirmSlugInput }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể xử lý yêu cầu");
      if (json.exportData) {
        const blob = new Blob([JSON.stringify(json.exportData, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `pdpl-export-${reqItem.tenantSlug || reqItem.tenantId}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
      onFeedback({ type: "ok", message: `Đã xử lý yêu cầu (${action}).` });
      await loadCompliance();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleErase(e: React.FormEvent) {
    e.preventDefault();
    setErasing(true);
    try {
      const res = await fetch("/api/super/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "erase-tenant-data",
          tenantId: eraseTenantId,
          confirmSlug,
          reason: eraseReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể xoá dữ liệu tổ chức");
      setEraseTenantId("");
      setConfirmSlug("");
      setEraseReason("");
      onFeedback({
        type: "ok",
        message: `Đã xoá dữ liệu PDPL của tổ chức (${json.stats.registrationsDeleted} đăng ký, ${json.stats.emailLogsDeleted} log email; Audit Log bất biến được giữ nguyên).`,
      });
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setErasing(false);
    }
  }

  const backup = data?.backupStatus || {};

  return (
    <div className="space-y-6 text-xs">
      <ComplianceU7Panels />
      {/* U6-6: Nút Khoá khẩn cấp toàn hệ thống (API #52) + Quy trình 6 bước xử lý sự cố */}
      <div
        data-testid="super-lockdown-panel"
        className={`rounded-2xl border p-5 space-y-4 ${
          lockdownState.enabled
            ? "bg-rose-50 border-rose-300"
            : "bg-white border-slate-200"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Khoá khẩn cấp toàn hệ thống (Lockdown)
            </h3>
            <p className="text-slate-600 mt-0.5">
              Khi bật: chặn mọi đăng nhập (trừ Super Admin có 2FA), thu hồi toàn bộ phiên đang mở (trừ phiên của bạn), đưa form/lễ tân/LCD về bảo trì và trả 503 ở API công khai.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-extrabold ${
              lockdownState.enabled
                ? "bg-rose-600 text-white"
                : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {lockdownState.enabled ? "ĐANG KHOÁ KHẨN CẤP" : "BÌNH THƯỜNG"}
          </span>
        </div>

        {lockdownState.enabled && lockdownState.reason && (
          <div className="p-3 rounded-xl bg-white border border-rose-200 text-rose-900">
            <strong>Lý do đang khoá:</strong> {lockdownState.reason}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={lockdownReason}
            onChange={(e) => setLockdownReason(e.target.value)}
            placeholder={
              lockdownState.enabled
                ? "Nhập lý do mở lại hệ thống (bắt buộc)..."
                : "Nhập lý do bật khoá khẩn cấp (bắt buộc)..."
            }
            className="flex-1 min-w-[260px] h-9 px-3 rounded-lg border border-slate-300 bg-white"
          />
          {lockdownState.enabled ? (
            <button
              type="button"
              disabled={togglingLockdown}
              onClick={() => handleToggleLockdown(false)}
              className="px-4 h-9 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {togglingLockdown ? "Đang mở…" : "Tắt Lockdown (Mở lại hệ thống)"}
            </button>
          ) : (
            <button
              type="button"
              disabled={togglingLockdown}
              onClick={() => handleToggleLockdown(true)}
              className="px-4 h-9 rounded-lg bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {togglingLockdown ? "Đang khoá…" : "Khoá khẩn cấp toàn hệ thống"}
            </button>
          )}
        </div>

        <details className="pt-2 border-t border-slate-200/80">
          <summary className="cursor-pointer font-bold text-slate-800">
            Xử lý sự cố — Quy trình 6 bước khi phát hiện xâm nhập
          </summary>
          <ol className="list-decimal list-inside space-y-1.5 mt-2 text-slate-700 leading-relaxed">
            <li><strong>Phát hiện:</strong> Mở Nhật ký bảo mật &amp; Lịch sử đăng nhập để xác nhận hành vi bất thường.</li>
            <li><strong>Khoá ngay:</strong> Bấm nút Khoá khẩn cấp toàn hệ thống ở trên, khoá tài khoản bị xâm nhập.</li>
            <li><strong>Xem thiệt hại:</strong> Kiểm tra Nhật ký Audit xem dữ liệu nào của tenant nào đã bị xem/sửa/xoá.</li>
            <li><strong>Khôi phục dữ liệu:</strong> Xoá ít → vào Thùng rác khôi phục; sự cố lớn → Snapshot hoặc PITR trên Supabase Dashboard.</li>
            <li><strong>Báo cáo theo luật:</strong> Thông báo cơ quan chức năng và người bị ảnh hưởng theo Luật 91/2025 nếu có rò rỉ dữ liệu cá nhân.</li>
            <li><strong>Vá lỗi + đổi khoá:</strong> Xoay vòng toàn bộ secret (ký vé, Supabase, Brevo, payOS) và ghi lại vào Nhật ký sự cố (Nhóm 6).</li>
          </ol>
        </details>
      </div>

      {/* Backup Read-only Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Sao lưu &amp; Khôi phục (Chỉ đọc — Backup/PITR)</h3>
          <a
            href="/api/super/audit-logs/export.xlsx"
            className="px-3.5 py-2 rounded-xl text-white font-bold"
            style={{ backgroundColor: "#0A2969" }}
          >
            Xuất Excel Nhật ký Audit
          </a>
        </div>
        <p className="text-slate-700">
          <strong>Hạ tầng:</strong> {backup.provider || "Supabase Managed Postgres"} ·{" "}
          <strong>Pháp lý:</strong> {backup.legalBasis || "PDPL 91/2025/QH15"}
        </p>
        <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
          {backup.restorePolicy ||
            "Restore / PITR thực hiện trực tiếp trên Supabase Dashboard. Super Admin Console không cho phép xoá/sửa Audit Log."}
        </p>
      </div>

      {/* Abnormal Login & Login History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Cảnh báo đăng nhập bất thường (Khoá tạm: {(data?.tempLockedUsers || []).length} · Đa IP 24h:{" "}
            {(data?.multiIpAlerts || []).length})
          </h3>
          {(data?.tempLockedUsers || []).length === 0 && (data?.multiIpAlerts || []).length === 0 ? (
            <p className="text-slate-500">Không phát hiện cảnh báo đăng nhập bất thường.</p>
          ) : (
            <div className="space-y-2">
              {(data?.tempLockedUsers || []).map((u: any) => (
                <div key={u.id} className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                  <strong>{u.email}</strong> ({u.tenantName || "System"}) — Sai {u.failedLoginCount} lần,
                  khoá tới {formatVietnamTimestamp(u.lockedUntilAt)}
                </div>
              ))}
              {(data?.multiIpAlerts || []).map((m: any) => (
                <div key={m.userId} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <strong>{m.userEmail}</strong> đăng nhập từ {m.distinctIpCount} IP khác nhau trong 24h:{" "}
                  {m.ips.join(", ")}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Lịch sử đăng nhập (90 ngày — API #43)</h3>
            <select
              value={loginFilter}
              onChange={(e) => setLoginFilter(e.target.value as any)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-[11px]"
            >
              <option value="ALL">Tất cả</option>
              <option value="true">Thành công</option>
              <option value="false">Thất bại</option>
            </select>
          </div>
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {loginHist.length === 0 ? (
              <p className="text-slate-500">Chưa có bản ghi trong bảng login_history.</p>
            ) : (
              loginHist.map((ev: any) => (
                <div
                  key={ev.id}
                  className={`p-2 rounded-lg border flex flex-wrap items-start justify-between gap-2 ${
                    ev.abnormal ? "border-rose-300 bg-rose-50/70" : "border-slate-100"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className={`font-bold ${ev.success ? "text-emerald-700" : "text-rose-700"}`}>
                        {ev.success ? "OK" : "THẤT BẠI"}
                      </span>
                      <span aria-hidden>·</span>
                      <span className="break-all">{ev.userEmail || "Không rõ"}</span>
                      {ev.abnormal && (
                        <span className="inline-flex max-w-full break-words px-1.5 py-0.5 rounded bg-rose-700 text-white text-[10px] font-bold">
                          BẤT THƯỜNG ({(ev.abnormalReasons || []).join(", ")})
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 break-words">
                      IP: {ev.ip || "—"} · {ev.tenantName || "System"}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0 whitespace-nowrap">
                    {formatVietnamTimestamp(ev.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* PDPL Data Requests Queue (API #46 — Luật 91/2025) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          Yêu cầu Xuất / Xoá dữ liệu Tổ chức (PDPL 91/2025 — API #46)
        </h3>
        <form onSubmit={handleCreateDataRequest} className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select
            required
            value={reqTenantId}
            onChange={(e) => setReqTenantId(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">-- Chọn tổ chức --</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.slug})
              </option>
            ))}
          </select>
          <select
            value={reqType}
            onChange={(e) => setReqType(e.target.value as any)}
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
          >
            <option value="EXPORT">EXPORT (Xuất dữ liệu)</option>
            <option value="DELETE">DELETE (Xoá dữ liệu)</option>
          </select>
          <input
            type="text"
            required
            minLength={5}
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            placeholder="Lý do / căn cứ yêu cầu (≥5 ký tự)…"
            className="h-9 px-3 rounded-lg border border-slate-300"
          />
          <button
            type="submit"
            className="h-9 px-3 rounded-lg text-white font-bold cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            + Tạo yêu cầu PDPL
          </button>
        </form>
        {dataReqs.length > 0 && (
          <div className="space-y-1.5">
            {dataReqs.map((dr) => (
              <div key={dr.id} className="p-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>{dr.type}</strong> · {dr.tenantName || dr.tenantSlug} ·{" "}
                  <span className="font-bold text-blue-900">{dr.status}</span>
                  <div className="text-[11px] text-slate-600">{dr.reason}</div>
                </div>
                {dr.status !== "EXECUTED" && dr.status !== "REJECTED" && (
                  <div className="flex gap-1.5">
                    {dr.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => handleExecuteDataRequest(dr, "APPROVE")}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold cursor-pointer"
                      >
                        Duyệt
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExecuteDataRequest(dr, "EXECUTE")}
                      className="px-2.5 py-1 rounded-lg bg-blue-900 text-white font-bold cursor-pointer"
                    >
                      Thực thi ({dr.type})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExecuteDataRequest(dr, "REJECT")}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold cursor-pointer"
                    >
                      Từ chối
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2-Step PDPL Tenant Data Erasure */}
      <form
        onSubmit={handleErase}
        className="bg-white rounded-2xl border border-rose-200 p-5 space-y-3"
      >
        <h3 className="text-sm font-bold text-rose-800">
          Xoá dữ liệu cá nhân của tổ chức theo yêu cầu PDPL (Xác nhận 2 bước)
        </h3>
        <p className="text-slate-600">
          Chỉ áp dụng cho tổ chức đang <strong>SUSPENDED (Tạm khoá)</strong>. Xoá toàn bộ hồ sơ đăng ký,
          đồng ý dữ liệu cá nhân, log email; <strong>giữ nguyên Audit Log bất biến</strong>.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Chọn tổ chức (đã tạm khoá) *</label>
            <select
              required
              value={eraseTenantId}
              onChange={(e) => setEraseTenantId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">-- Chọn tổ chức --</option>
              {tenants
                .filter((t) => t.status === "SUSPENDED")
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nhập lại chính xác slug tổ chức *</label>
            <input
              type="text"
              required
              value={confirmSlug}
              onChange={(e) => setConfirmSlug(e.target.value)}
              placeholder="vd: cong-ty-abc"
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Lý do / Số văn bản PDPL *</label>
            <input
              type="text"
              required
              value={eraseReason}
              onChange={(e) => setEraseReason(e.target.value)}
              placeholder="Yêu cầu huỷ dữ liệu khách thuê..."
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={erasing}
          className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
        >
          {erasing ? "Đang xoá dữ liệu…" : "Xác nhận xoá dữ liệu vận hành"}
        </button>
      </form>
    </div>
  );
}
