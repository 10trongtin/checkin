"use client";

import { useCallback, useEffect, useState } from "react";

export function ComplianceU7Panels() {
  const [subTab, setSubTab] = useState<"SECURITY" | "SNAPSHOTS" | "DSR">("SECURITY");

  // Security Events state
  const [secItems, setSecItems] = useState<any[]>([]);
  const [secPage, setSecPage] = useState(1);
  const [secTotalPages, setSecTotalPages] = useState(1);
  const [secType, setSecType] = useState("ALL");
  const [secSeverity, setSecSeverity] = useState("ALL");
  const [secQ, setSecQ] = useState("");

  // Snapshots & Restore state
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [pitrInfo, setPitrInfo] = useState<any>(null);
  const [restoreRequests, setRestoreRequests] = useState<any[]>([]);
  const [tenants, setTenants] = useState<Array<{ id: string; name: string }>>([]);
  const [snapTenantId, setSnapTenantId] = useState("");
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);

  // DSR state
  const [dsrs, setDsrs] = useState<any[]>([]);
  const [dsrForm, setDsrForm] = useState({
    tenantId: "",
    requesterName: "",
    requesterContact: "",
    type: "DELETE" as "DELETE" | "CORRECT" | "EXPORT",
    detail: "",
  });

  const loadSecurity = useCallback(async (page = secPage) => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "20",
      eventType: secType,
      severity: secSeverity,
      q: secQ,
    });
    const res = await fetch(`/api/super/security-events?${params.toString()}`);
    if (res.ok) {
      const json = await res.json();
      setSecItems(json.data?.items || []);
      setSecPage(json.data?.page || 1);
      setSecTotalPages(json.data?.totalPages || 1);
    }
  }, [secPage, secType, secSeverity, secQ]);

  const loadSnapshots = useCallback(async () => {
    const [snapRes, reqRes, tenRes] = await Promise.all([
      fetch("/api/super/snapshots"),
      fetch("/api/super/restore-requests"),
      fetch("/api/super/tenants?limit=100"),
    ]);
    if (snapRes.ok) {
      const j = await snapRes.json();
      setSnapshots(j.data?.items || []);
      setPitrInfo(j.data?.pitr || null);
    }
    if (reqRes.ok) {
      const j = await reqRes.json();
      setRestoreRequests(j.data || []);
    }
    if (tenRes.ok) {
      const j = await tenRes.json();
      const list = (j.tenants || j.data?.items || []).map((t: any) => ({ id: t.id, name: t.name }));
      setTenants(list);
      if (list[0]?.id && !snapTenantId) setSnapTenantId(list[0].id);
      if (list[0]?.id && !dsrForm.tenantId) {
        setDsrForm((prev) => ({ ...prev, tenantId: list[0].id }));
      }
    }
  }, [snapTenantId, dsrForm.tenantId]);

  const loadDsrs = useCallback(async () => {
    const res = await fetch("/api/super/data-subject-requests");
    if (res.ok) {
      const j = await res.json();
      setDsrs(j.data || []);
    }
  }, []);

  useEffect(() => {
    if (subTab === "SECURITY") loadSecurity(1);
    if (subTab === "SNAPSHOTS") loadSnapshots();
    if (subTab === "DSR") {
      loadDsrs();
      loadSnapshots();
    }
  }, [subTab, loadSecurity, loadSnapshots, loadDsrs]);

  async function handleTakeSnapshot() {
    if (!snapTenantId) return;
    setBusyMsg("Đang chụp snapshot mã hóa...");
    try {
      const res = await fetch("/api/super/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: snapTenantId }),
      });
      if (res.ok) {
        setBusyMsg("Đã chụp snapshot thành công.");
        await loadSnapshots();
      } else {
        const j = await res.json();
        setBusyMsg(j?.error?.message || "Lỗi chụp snapshot");
      }
    } catch {
      setBusyMsg("Lỗi kết nối khi chụp snapshot");
    }
  }

  async function handlePreviewRestore(snapshotId: string) {
    setBusyMsg("Đang phân tích bản xem trước...");
    const res = await fetch(`/api/super/snapshots/${snapshotId}/preview-restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const j = await res.json();
      setPreviewResult(j.data);
      setBusyMsg(null);
    }
  }

  async function handleExecuteRestore(snapshotId: string) {
    setBusyMsg("Đang khôi phục dữ liệu...");
    const res = await fetch(`/api/super/snapshots/${snapshotId}/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Super Admin khôi phục từ bảng điều khiển" }),
    });
    if (res.ok) {
      const j = await res.json();
      setPreviewResult(null);
      setBusyMsg(
        `Đã khôi phục ${j.data?.restoredEvents ?? 0} sự kiện và ${j.data?.restoredRegistrations ?? 0} đăng ký.`
      );
      await loadSnapshots();
    }
  }

  async function handleResolveRestoreRequest(id: string, action: "APPROVE" | "REJECT") {
    const res = await fetch(`/api/super/restore-requests/${id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await loadSnapshots();
    }
  }

  async function handleCreateDsr(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/super/data-subject-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dsrForm),
    });
    if (res.ok) {
      setDsrForm((p) => ({ ...p, requesterName: "", requesterContact: "", detail: "" }));
      await loadDsrs();
    }
  }

  async function handleDsrStatus(id: string, status: "IN_PROGRESS" | "DONE" | "REJECTED") {
    const res = await fetch(`/api/super/data-subject-requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadDsrs();
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <h3 className="text-base font-bold text-slate-900">
          Bảo mật, Sao lưu &amp; Quyền Dữ liệu (§28.9–§28.11)
        </h3>
        <div className="flex gap-2">
          {(
            [
              ["SECURITY", "Nhật ký Bảo mật"],
              ["SNAPSHOTS", "Snapshot & Khôi phục"],
              ["DSR", "Yêu cầu Dữ liệu (DSR)"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                subTab === key
                  ? "bg-[#0A2969] text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {busyMsg && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          {busyMsg}
        </div>
      )}

      {subTab === "SECURITY" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              value={secType}
              onChange={(e) => setSecType(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Mọi loại sự kiện</option>
              <option value="LOGIN_FAILED">Đăng nhập lỗi</option>
              <option value="LOGIN_SUCCESS">Đăng nhập thành công</option>
              <option value="LOCKDOWN">Lockdown khẩn cấp</option>
              <option value="TOTP">2FA / TOTP</option>
              <option value="BREAK_GLASS">Break-glass</option>
              <option value="RESTORE">Khôi phục dữ liệu</option>
              <option value="DSR">DSR</option>
            </select>
            <select
              value={secSeverity}
              onChange={(e) => setSecSeverity(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Mọi mức độ</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="WARN">WARN</option>
              <option value="INFO">INFO</option>
            </select>
            <input
              value={secQ}
              onChange={(e) => setSecQ(e.target.value)}
              placeholder="Tìm IP, email, hành động..."
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs min-w-[200px]"
            />
            <button
              type="button"
              onClick={() => loadSecurity(1)}
              className="rounded-lg bg-[#0A2969] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Lọc
            </button>
            <a
              href={`/api/super/security-events?format=xlsx&eventType=${secType}&severity=${secSeverity}&q=${encodeURIComponent(secQ)}`}
              className="ml-auto rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Xuất Excel (.xlsx)
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2">Thời gian</th>
                  <th className="p-2">Mức độ</th>
                  <th className="p-2">Loại</th>
                  <th className="p-2">Tài khoản / IP</th>
                  <th className="p-2">Mô tả</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {secItems.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2 whitespace-nowrap text-slate-500">
                      {new Date(it.createdAt).toLocaleString("vi-VN")}
                    </td>
                    <td className="p-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          it.severity === "CRITICAL"
                            ? "bg-rose-100 text-rose-700"
                            : it.severity === "WARN"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {it.severity}
                      </span>
                    </td>
                    <td className="p-2 font-medium">{it.eventType}</td>
                    <td className="p-2 text-slate-600">
                      {it.actorEmail || "—"} · {it.ip || "—"}
                    </td>
                    <td className="p-2 text-slate-700">{it.summary}</td>
                  </tr>
                ))}
                {secItems.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-slate-500">
                      Không có sự kiện bảo mật phù hợp.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Trang {secPage}/{secTotalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={secPage <= 1}
                onClick={() => loadSecurity(secPage - 1)}
                className="rounded border px-2 py-1 disabled:opacity-40"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={secPage >= secTotalPages}
                onClick={() => loadSecurity(secPage + 1)}
                className="rounded border px-2 py-1 disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === "SNAPSHOTS" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={snapTenantId}
                onChange={(e) => setSnapTenantId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleTakeSnapshot}
                className="rounded-lg bg-[#0A2969] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Chụp Snapshot ngay
              </button>
            </div>
            {pitrInfo && (
              <a
                href={pitrInfo.dashboardUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-[#0A2969] underline"
              >
                Mở Supabase PITR Backups →
              </a>
            )}
          </div>

          {previewResult && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs space-y-2">
              <div className="font-bold text-amber-900">
                Xem trước khôi phục Snapshot ({new Date(previewResult.snapshotCreatedAt).toLocaleString("vi-VN")})
              </div>
              <div>
                Sự kiện có thể khôi phục: <strong>{previewResult.eventsMissingInDb + previewResult.eventsSoftDeletedInDb}</strong> ·{" "}
                Đăng ký có thể khôi phục: <strong>{previewResult.registrationsMissingInDb + previewResult.registrationsSoftDeletedInDb}</strong>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleExecuteRestore(previewResult.snapshotId)}
                  className="rounded bg-amber-700 px-3 py-1 font-semibold text-white"
                >
                  Xác nhận khôi phục
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewResult(null)}
                  className="rounded border border-amber-400 bg-white px-3 py-1 font-semibold text-amber-900"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2">Tổ chức</th>
                  <th className="p-2">Loại</th>
                  <th className="p-2">Quy mô</th>
                  <th className="p-2">Thời điểm</th>
                  <th className="p-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {snapshots.map((s) => (
                  <tr key={s.id}>
                    <td className="p-2 font-medium">{s.tenantName || s.tenantId}</td>
                    <td className="p-2">{s.type}</td>
                    <td className="p-2">
                      {s.eventCount} sự kiện · {s.registrationCount} đăng ký
                    </td>
                    <td className="p-2 text-slate-500">
                      {new Date(s.createdAt).toLocaleString("vi-VN")}
                    </td>
                    <td className="p-2 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handlePreviewRestore(s.id)}
                        className="rounded border border-slate-300 px-2 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Xem trước khôi phục
                      </button>
                    </td>
                  </tr>
                ))}
                {snapshots.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-slate-500">
                      Chưa có snapshot nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {restoreRequests.length > 0 && (
            <div className="pt-2 border-t space-y-2">
              <div className="text-xs font-bold text-slate-800">Yêu cầu khôi phục từ Tổ chức</div>
              {restoreRequests.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs">
                  <div>
                    <strong>{r.tenantName}</strong> ({r.scope}) — {r.reason} ·{" "}
                    <span className="font-semibold">{r.status}</span>
                  </div>
                  {r.status === "PENDING" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolveRestoreRequest(r.id, "APPROVE")}
                        className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                      >
                        Duyệt &amp; Khôi phục
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveRestoreRequest(r.id, "REJECT")}
                        className="rounded border border-rose-300 px-2.5 py-1 font-semibold text-rose-700"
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
      )}

      {subTab === "DSR" && (
        <div className="space-y-4">
          <form onSubmit={handleCreateDsr} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-5">
            <select
              value={dsrForm.tenantId}
              onChange={(e) => setDsrForm((p) => ({ ...p, tenantId: e.target.value }))}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <input
              required
              placeholder="Tên khách yêu cầu"
              value={dsrForm.requesterName}
              onChange={(e) => setDsrForm((p) => ({ ...p, requesterName: e.target.value }))}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
            <input
              required
              placeholder="Email / SĐT"
              value={dsrForm.requesterContact}
              onChange={(e) => setDsrForm((p) => ({ ...p, requesterContact: e.target.value }))}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
            <select
              value={dsrForm.type}
              onChange={(e) => setDsrForm((p) => ({ ...p, type: e.target.value as any }))}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="DELETE">Xóa dữ liệu (DELETE)</option>
              <option value="CORRECT">Sửa dữ liệu (CORRECT)</option>
              <option value="EXPORT">Xuất dữ liệu (EXPORT)</option>
            </select>
            <button
              type="submit"
              className="rounded bg-[#0A2969] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Tạo DSR (hạn 30d)
            </button>
          </form>

          <div className="space-y-2">
            {dsrs.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">
                    [{d.type}] {d.requesterName} ({d.requesterContact}) · {d.tenantName}
                  </div>
                  <div className="text-slate-500">
                    Hạn xử lý: {new Date(d.dueAt).toLocaleDateString("vi-VN")}{" "}
                    {d.isOverdue && <span className="font-bold text-rose-600">(QUÁ HẠN)</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{d.status}</span>
                  {(d.status === "PENDING" || d.status === "IN_PROGRESS") && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDsrStatus(d.id, "DONE")}
                        className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                      >
                        Hoàn tất
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDsrStatus(d.id, "REJECTED")}
                        className="rounded border border-rose-300 px-2.5 py-1 font-semibold text-rose-700"
                      >
                        Từ chối
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {dsrs.length === 0 && (
              <p className="text-center text-xs text-slate-500 py-4">Chưa có yêu cầu dữ liệu cá nhân nào.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
