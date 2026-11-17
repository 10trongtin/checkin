"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

interface EventsSectionProps {
  tenants: Array<{ id: string; name: string; slug: string }>;
  initialTenantId?: string;
  initialStatus?: string;
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}

const STATUS_BADGES: Record<string, string> = {
  OPEN: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  DRAFT: "bg-slate-100 text-slate-700 border border-slate-200",
  CLOSED: "bg-amber-50 text-amber-800 border border-amber-200",
  CANCELLED: "bg-rose-50 text-rose-700 border border-rose-200",
  ARCHIVED: "bg-slate-200 text-slate-700",
  DELETED: "bg-rose-100 text-rose-800 border border-rose-200",
};

export function EventsSection({
  tenants,
  initialTenantId = "",
  initialStatus = "ALL",
  onFeedback,
}: EventsSectionProps) {
  const [events, setEvents] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [tenantId, setTenantId] = useState(initialTenantId);
  const [status, setStatus] = useState(initialStatus || "ALL");
  const [sortBy, setSortBy] = useState<"createdAt" | "startsAt">("createdAt");
  const [hardDeleteTarget, setHardDeleteTarget] = useState<any | null>(null);
  const [hardDeleteReason, setHardDeleteReason] = useState("");
  const [hardDeleteConfirmName, setHardDeleteConfirmName] = useState("");
  const [hardDeleting, setHardDeleting] = useState(false);

  useEffect(() => {
    if (initialTenantId !== undefined) setTenantId(initialTenantId);
    if (initialStatus !== undefined) setStatus(initialStatus || "ALL");
  }, [initialTenantId, initialStatus]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: "20",
        status,
        sortBy,
      });
      if (search.trim()) qs.set("search", search.trim());
      if (tenantId) qs.set("tenantId", tenantId);

      const res = await fetch(`/api/super/events?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải danh sách sự kiện");
      setEvents(json.events || []);
      setTotal(json.total ?? 0);
      setTotalPages(json.totalPages ?? 1);
      if (json.countsByStatus) setCounts(json.countsByStatus);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [page, status, sortBy, search, tenantId, onFeedback]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  async function handleRestore(ev: any) {
    try {
      const res = await fetch(`/api/super/events/${ev.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESTORE",
          reason: "Super Admin khôi phục từ danh sách sự kiện DELETED",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể khôi phục sự kiện");
      onFeedback({
        type: "ok",
        message: `Đã khôi phục sự kiện "${ev.name}" (báo email tới ${json.emailNotificationStatus?.sent ?? 0}/${json.emailNotificationStatus?.attempted ?? 0} địa chỉ Admin tenant).`,
      });
      await loadEvents();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleHardDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!hardDeleteTarget) return;
    setHardDeleting(true);
    try {
      const res = await fetch(`/api/super/events/${hardDeleteTarget.id}/hard-delete`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: hardDeleteReason,
          confirmName: hardDeleteConfirmName,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể xoá cứng sự kiện");
      onFeedback({
        type: "ok",
        message: `Đã xoá cứng thủ công sự kiện "${hardDeleteTarget.name}". Nhật ký Audit Log vẫn được bảo toàn.`,
      });
      setHardDeleteTarget(null);
      setHardDeleteReason("");
      setHardDeleteConfirmName("");
      await loadEvents();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setHardDeleting(false);
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          10. Quản lý sự kiện của mọi tổ chức (Toàn quyền)
        </h2>
        <p className="text-slate-500">
          Tìm kiếm, xem chi tiết đầy đủ, sửa mọi trường (kể cả OPEN), đóng/huỷ, xoá mềm (khôi phục 30 ngày).
          Mọi thao tác đều ghi Audit Log và tự gửi email báo Admin của tổ chức.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm tên sự kiện, slug, địa điểm, tên/slug tổ chức…"
          className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
        />
        <select
          value={tenantId}
          onChange={(e) => {
            setTenantId(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
        >
          <option value="">Tất cả tổ chức</option>
          {tenants.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.slug})
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
            setEvents([]);
            setTotal(0);
            setTotalPages(1);
          }}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
        >
          <option value="ALL">Đang hoạt động / Nháp / Đóng ({counts.allNonDeleted ?? 0})</option>
          <option value="OPEN">OPEN ({counts.open ?? 0})</option>
          <option value="DRAFT">DRAFT ({counts.draft ?? 0})</option>
          <option value="CLOSED">CLOSED ({counts.closed ?? 0})</option>
          <option value="CANCELLED">CANCELLED ({counts.cancelled ?? 0})</option>
          <option value="ARCHIVED">ARCHIVED ({counts.archived ?? 0})</option>
          <option value="DELETED">DELETED — Thùng rác 30d ({counts.deleted ?? 0})</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
        >
          <option value="createdAt">Sắp xếp: Mới tạo nhất</option>
          <option value="startsAt">Sắp xếp: Ngày diễn ra</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-slate-500">Đang tải danh sách sự kiện…</div>
        ) : events.length === 0 ? (
          <div className="p-8 text-center text-slate-500">Không có sự kiện nào phù hợp bộ lọc.</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-3 px-4">Tổ chức</th>
                <th className="py-3 px-4">Sự kiện / Slug</th>
                <th className="py-3 px-4">Ngày giờ / Địa điểm</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 whitespace-nowrap">Đăng ký / Đã đến</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-4">
                    <Link
                      href={`/super/tenants/${ev.tenantId}`}
                      className="font-bold text-slate-900 hover:underline break-words block max-w-[200px]"
                    >
                      {ev.tenantName}
                    </Link>
                    <div className="text-[11px] text-slate-500">
                      <code>{ev.tenantSlug}</code>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <Link
                      href={`/super/events/${ev.id}`}
                      className="font-bold text-blue-900 hover:underline text-sm block"
                    >
                      {ev.name}
                    </Link>
                    <div className="text-[11px] text-slate-500">
                      <code>{ev.slug}</code> ·{" "}
                      {ev.status === "DELETED" ? (
                        <span className="font-bold text-rose-700">DELETED</span>
                      ) : (
                        <span>
                          Chế độ:{" "}
                          {ev.registrationMode === "APPROVAL"
                            ? "Cần duyệt (APPROVAL)"
                            : ev.registrationMode === "INVITE_ONLY"
                            ? "Danh sách mời (INVITE_ONLY)"
                            : "Mở tự do (OPEN)"}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-[11px] text-slate-700">
                    <div>{formatVietnamTimestamp(ev.startsAt)}</div>
                    <div className="text-slate-500 truncate max-w-[220px]">{ev.location}</div>
                  </td>
                  <td className="py-3 px-4 space-y-1">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        STATUS_BADGES[ev.status] || ""
                      }`}
                    >
                      {ev.status}
                    </span>
                    {ev.cancelledAt && (
                      <div className="text-[11px] font-bold text-rose-700">ĐÃ HUỶ</div>
                    )}
                    {ev.status === "DELETED" && ev.restoreDeadlineAt && (
                      <div className="text-[11px] text-rose-700">
                        Khôi phục trước {ev.restoreDeadlineAt.slice(0, 10)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {ev.stats.registered} / {ev.stats.checkedIn} đã đến
                    <div className="text-[11px] font-normal text-slate-500 whitespace-nowrap">
                      Sức chứa: {ev.capacity ?? "Không giới hạn"}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    <Link
                      href={`/super/events/${ev.id}`}
                      className="inline-flex px-3 py-1.5 rounded-lg bg-blue-50 text-blue-900 font-bold hover:bg-blue-100"
                    >
                      Xem chi tiết
                    </Link>
                    {ev.canRestore && (
                      <button
                        type="button"
                        onClick={() => handleRestore(ev)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                      >
                        Khôi phục
                      </button>
                    )}
                    {ev.canHardDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setHardDeleteTarget(ev);
                          setHardDeleteReason("");
                          setHardDeleteConfirmName("");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold hover:bg-rose-800 cursor-pointer"
                      >
                        Xoá cứng
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!loading && totalPages > 1 && (
          <div className="p-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-slate-500">
              Trang {page}/{totalPages} ({total} sự kiện)
            </span>
            <div className="space-x-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Manual 2-Step Hard Delete (>30d expired DELETED event — §21) */}
      {hardDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleHardDelete}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs"
          >
            <h3 className="text-base font-bold text-rose-800">
              Xoá cứng sự kiện đã quá hạn 30 ngày
            </h3>
            <p className="text-slate-600">
              Thao tác thủ công này xoá vĩnh viễn sự kiện <strong>{hardDeleteTarget.name}</strong> và toàn bộ
              đăng ký liên quan. Audit Log vẫn được giữ lại.
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lý do xoá cứng (≥5 ký tự) *</label>
              <input
                type="text"
                required
                minLength={5}
                value={hardDeleteReason}
                onChange={(e) => setHardDeleteReason(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Nhập chính xác tên sự kiện (<code>{hardDeleteTarget.name}</code>) để xác nhận *
              </label>
              <input
                type="text"
                required
                value={hardDeleteConfirmName}
                onChange={(e) => setHardDeleteConfirmName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHardDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Huỷ bỏ
              </button>
              <button
                type="submit"
                disabled={
                  hardDeleting ||
                  hardDeleteConfirmName.trim() !== hardDeleteTarget.name.trim() ||
                  hardDeleteReason.trim().length < 5
                }
                className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-40"
              >
                {hardDeleting ? "Đang xoá cứng…" : "Xác nhận xoá vĩnh viễn"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
