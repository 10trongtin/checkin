"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface SnapshotRow {
  id: string;
  type: "AUTO" | "MANUAL";
  sizeBytes: number;
  eventCount: number;
  registrationCount: number;
  createdAt: string;
}

interface TrashRow {
  id: string;
  itemType: "EVENT" | "REGISTRATION";
  title: string;
  subtitle?: string;
  deletedAt: string;
  daysLeft: number;
}

interface RestoreReqRow {
  id: string;
  scope: "TENANT" | "EVENT";
  eventTitle?: string | null;
  reason: string;
  status: string;
  createdAt: string;
}

interface DsrRow {
  id: string;
  requesterName: string;
  requesterContact: string;
  type: "DELETE" | "CORRECT" | "EXPORT";
  status: string;
  dueAt: string;
  isOverdue: boolean;
  createdAt: string;
}

export default function TenantMyDataPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [latestSnapshot, setLatestSnapshot] = useState<SnapshotRow | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [trashItems, setTrashItems] = useState<TrashRow[]>([]);
  const [restoreRequests, setRestoreRequests] = useState<RestoreReqRow[]>([]);
  const [dsrs, setDsrs] = useState<DsrRow[]>([]);
  const [events, setEvents] = useState<Array<{ id: string; title: string }>>([]);

  const [reqScope, setReqScope] = useState<"TENANT" | "EVENT">("TENANT");
  const [reqEventId, setReqEventId] = useState("");
  const [reqSnapshotId, setReqSnapshotId] = useState("");
  const [reqReason, setReqReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/my-data");
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Không thể tải dữ liệu");
      const d = json.data;
      setLatestSnapshot(d.latestSnapshot ?? null);
      setSnapshots(d.snapshots ?? []);
      setTrashItems(d.trashItems ?? []);
      setRestoreRequests(d.restoreRequests ?? []);
      setDsrs(d.dataSubjectRequests ?? []);
      setEvents(d.events ?? []);
      if (d.latestSnapshot?.id) setReqSnapshotId(d.latestSnapshot.id);
    } catch (e: any) {
      setError(e?.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleRestoreTrash(item: TrashRow) {
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/my-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, itemType: item.itemType }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Khôi phục thất bại");
      setMessage(`Đã khôi phục "${item.title}" từ thùng rác.`);
      await loadData();
    } catch (e: any) {
      setError(e?.message || "Lỗi khôi phục");
    }
  }

  async function handleRequestRestore(e: React.FormEvent) {
    e.preventDefault();
    if (reqReason.trim().length < 5) {
      setError("Vui lòng nhập lý do khôi phục (ít nhất 5 ký tự).");
      return;
    }
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/snapshots/request-restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: reqScope,
          eventId: reqScope === "EVENT" && reqEventId ? reqEventId : null,
          snapshotId: reqSnapshotId || null,
          reason: reqReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Gửi yêu cầu thất bại");
      setReqReason("");
      setMessage("Đã gửi yêu cầu khôi phục dữ liệu tới đội ngũ vận hành nền tảng.");
      await loadData();
    } catch (e: any) {
      setError(e?.message || "Lỗi gửi yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0A2969]">Dữ liệu của tôi &amp; Khôi phục</h1>
          <p className="mt-1 text-sm text-slate-600">
            Xem bản sao lưu gần nhất của tổ chức, khôi phục nhanh mục trong thùng rác và theo dõi yêu cầu dữ liệu cá nhân.
          </p>
        </div>
        <Link
          href="/admin/settings"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          ← Quay lại Cài đặt
        </Link>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải thông tin sao lưu &amp; dữ liệu...
        </div>
      ) : (
        <>
          {/* 1. Latest snapshot & request restore */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Bản sao lưu (Snapshot) gần nhất</h2>
              {latestSnapshot ? (
                <div className="mt-3 space-y-2 text-sm text-slate-700">
                  <div>
                    <span className="text-slate-500">Thời điểm chụp: </span>
                    <span className="font-medium">{new Date(latestSnapshot.createdAt).toLocaleString("vi-VN")}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Loại: </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">{latestSnapshot.type}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Quy mô: </span>
                    <span>
                      {latestSnapshot.eventCount} sự kiện · {latestSnapshot.registrationCount} đăng ký
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  Chưa có snapshot tự động nào được ghi nhận cho tổ chức.
                </p>
              )}
            </div>

            <form
              onSubmit={handleRequestRestore}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h2 className="text-base font-semibold text-slate-900">Yêu cầu khôi phục từ bản sao lưu</h2>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={reqScope}
                  onChange={(e) => setReqScope(e.target.value as "TENANT" | "EVENT")}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="TENANT">Toàn bộ tổ chức</option>
                  <option value="EVENT">Theo sự kiện</option>
                </select>
                <select
                  value={reqSnapshotId}
                  onChange={(e) => setReqSnapshotId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Bản sao lưu mới nhất</option>
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {new Date(s.createdAt).toLocaleString("vi-VN")} ({s.type})
                    </option>
                  ))}
                </select>
              </div>
              {reqScope === "EVENT" && (
                <select
                  value={reqEventId}
                  onChange={(e) => setReqEventId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">-- Chọn sự kiện --</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              )}
              <textarea
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                rows={2}
                placeholder="Mô tả sự cố / lý do cần khôi phục dữ liệu..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#0A2969] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082052] disabled:opacity-50"
              >
                {submitting ? "Đang gửi..." : "Gửi yêu cầu khôi phục"}
              </button>
            </form>
          </div>

          {/* 2. Tenant Trash (1-click restore) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Thùng rác của tổ chức (còn trong 30 ngày)</h2>
            {trashItems.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Thùng rác hiện đang trống.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {trashItems.map((item) => (
                  <div key={`${item.itemType}-${item.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="text-sm font-medium text-slate-900">
                        [{item.itemType === "EVENT" ? "Sự kiện" : "Đăng ký"}] {item.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.subtitle ? `${item.subtitle} · ` : ""}
                        Xóa lúc {new Date(item.deletedAt).toLocaleString("vi-VN")} (còn {item.daysLeft} ngày)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreTrash(item)}
                      className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      Khôi phục ngay
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Restore History + DSR */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Lịch sử yêu cầu khôi phục</h2>
              {restoreRequests.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Chưa có yêu cầu khôi phục nào.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {restoreRequests.map((r) => (
                    <div key={r.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-900">
                          {r.scope === "EVENT" ? `Sự kiện: ${r.eventTitle || "—"}` : "Toàn tổ chức"}
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 border">
                          {r.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{r.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Yêu cầu dữ liệu cá nhân (DSR)</h2>
              {dsrs.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Chưa có yêu cầu DSR nào.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {dsrs.map((d) => (
                    <div key={d.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-900">
                          [{d.type}] {d.requesterName}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            d.isOverdue ? "bg-rose-100 text-rose-700" : "bg-white text-slate-700 border"
                          }`}
                        >
                          {d.status}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        Liên hệ: {d.requesterContact} · Hạn: {new Date(d.dueAt).toLocaleDateString("vi-VN")}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
