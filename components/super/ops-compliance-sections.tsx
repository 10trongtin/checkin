"use client";

import React, { useCallback, useEffect, useState } from "react";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

export function OpsSection({
  onFeedback,
}: {
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [ops, setOps] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [jobStatus, setJobStatus] = useState("");
  const [jobType, setJobType] = useState("");

  const loadOps = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (jobStatus) qs.set("jobStatus", jobStatus);
      if (jobType) qs.set("jobType", jobType);
      const res = await fetch(`/api/super/ops?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải dữ liệu giám sát");
      setOps(json);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [jobStatus, jobType, onFeedback]);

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
            7 ngày: {es.sent7d ?? 0} thành công · {es.failed7d ?? 0} lỗi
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
  const [eraseTenantId, setEraseTenantId] = useState("");
  const [confirmSlug, setConfirmSlug] = useState("");
  const [eraseReason, setEraseReason] = useState("");
  const [erasing, setErasing] = useState(false);

  const loadCompliance = useCallback(async () => {
    try {
      const res = await fetch("/api/super/compliance");
      const json = await res.json();
      if (res.ok) setData(json);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadCompliance();
  }, [loadCompliance]);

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
          <h3 className="text-sm font-bold text-slate-900">Lịch sử đăng nhập / mật khẩu gần nhất</h3>
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {(data?.loginEvents || []).map((ev: any) => (
              <div key={ev.id} className="p-2 rounded-lg border border-slate-100 flex justify-between gap-2">
                <div>
                  <code className="font-bold text-slate-800">{ev.action}</code> ·{" "}
                  <span>{ev.userEmail || "—"}</span>
                  <div className="text-[11px] text-slate-500">
                    IP: {ev.ip || "—"} · {ev.tenantName || "System"}
                  </div>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {formatVietnamTimestamp(ev.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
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
