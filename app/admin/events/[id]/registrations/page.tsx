"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

interface ConsentHistoryItem {
  id: string;
  purposeKey: "EVENT_PROCESSING" | "LCD_DISPLAY" | "MARKETING";
  granted: boolean;
  textVersion: string;
  source: string;
  createdAt: string;
}

interface RegistrationItem {
  id: string;
  eventId: string;
  fullName: string;
  phone: string;
  email: string;
  agencyId: string;
  agencyName: string;
  attendeeTypeId: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  timeSlotId: string | null;
  timeSlotLabel: string | null;
  status: string;
  registrationSource: string;
  ticketCode: string | null;
  ticketVersion: number;
  invitationImageUrl: string | null;
  plannedGuestCount: number;
  checkedInPartySize: number | null;
  checkedInAt: string | null;
  checkinMethod: string | null;
  createdAt: string;
  customFields: Record<string, any>;
  currentConsents: {
    EVENT_PROCESSING: boolean;
    LCD_DISPLAY: boolean;
    MARKETING: boolean;
  };
  consentHistory: ConsentHistoryItem[];
  latestEmail: {
    id: string;
    type: string;
    status: string;
    sentAt: string | null;
    errorMessage: string | null;
  } | null;
}

interface AgencyOption {
  id: string;
  name: string;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  REGISTERED: { label: "Đã có vé", cls: "bg-blue-100 text-blue-800" },
  CHECKED_IN: { label: "Đã check-in", cls: "bg-emerald-100 text-emerald-800" },
  PENDING_APPROVAL: { label: "Chờ duyệt", cls: "bg-amber-100 text-amber-800" },
  REJECTED: { label: "Đã từ chối", cls: "bg-rose-100 text-rose-800" },
  CANCELLED: { label: "Đã huỷ", cls: "bg-slate-200 text-slate-700" },
  EXPIRED: { label: "Hết hạn", cls: "bg-slate-200 text-slate-600" },
};

const PURPOSE_LABELS: Record<string, string> = {
  EVENT_PROCESSING: "Xử lý dữ liệu sự kiện (Bắt buộc)",
  LCD_DISPLAY: "Hiển thị ảnh trên màn hình LCD",
  MARKETING: "Nhận thông tin & ưu đãi",
};

function EventRegistrationsInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const eventId = params.id as string;

  const [eventName, setEventName] = useState("Danh sách đăng ký");
  const [agencies, setAgencies] = useState<AgencyOption[]>([]);
  const [userRole, setUserRole] = useState<string>("VIEWER");

  const [items, setItems] = useState<RegistrationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const initialSearch = searchParams.get("search") || "";
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [agencyFilter, setAgencyFilter] = useState(searchParams.get("agencyId") || "");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [selected, setSelected] = useState<RegistrationItem | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [manualNote, setManualNote] = useState("");
  const [partySizeInput, setPartySizeInput] = useState<string>("");
  const [partySizeReason, setPartySizeReason] = useState("");
  const [consentReason, setConsentReason] = useState("");

  const loadMetadata = useCallback(async () => {
    try {
      const [meRes, evRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch(`/api/admin/events/${eventId}`),
      ]);
      if (meRes.ok) {
        const meData = await meRes.json();
        setUserRole(meData.user?.role || "VIEWER");
      }
      if (evRes.ok) {
        const evData = await evRes.json();
        if (evData.event?.name) setEventName(evData.event.name);
        setAgencies(evData.agencies || []);
      }
    } catch {
      // Ignore optional metadata issues
    }
  }, [eventId]);

  const loadRegistrations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (searchQuery) qs.set("search", searchQuery);
      if (agencyFilter) qs.set("agencyId", agencyFilter);
      if (statusFilter) qs.set("status", statusFilter);

      const res = await fetch(`/api/admin/events/${eventId}/registrations?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi tải danh sách đăng ký");

      setItems(data.items || []);
      setTotal(Number(data.total || 0));

      setSelected((prev) => {
        if (!prev) return null;
        return (data.items || []).find((i: RegistrationItem) => i.id === prev.id) || null;
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [eventId, page, pageSize, searchQuery, agencyFilter, statusFilter]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  function openDetail(item: RegistrationItem) {
    setSelected(item);
    setManualNote("");
    setPartySizeInput(
      String(item.checkedInPartySize ?? 1 + (item.plannedGuestCount ?? 0))
    );
    setPartySizeReason("");
    setConsentReason("");
  }

  async function runAction(
    label: string,
    url: string,
    body?: Record<string, any>,
    closeAfter = false
  ) {
    try {
      setBusyAction(label);
      setToast(null);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Thao tác không thành công");

      setToast({ type: "ok", text: data.message || `${label} thành công` });
      if (closeAfter) setSelected(null);
      await loadRegistrations();
    } catch (err: any) {
      setToast({ type: "err", text: err.message });
    } finally {
      setBusyAction(null);
    }
  }

  const canManage = userRole === "ADMIN" || userRole === "EVENT_MANAGER";
  const isAdmin = userRole === "ADMIN";
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-5 border-b border-slate-200 gap-4">
        <div>
          <div className="flex items-center space-x-3 text-xs text-slate-500 mb-1">
            <Link href={`/admin/events/${eventId}/dashboard`} className="hover:underline">
              ← Bảng điều khiển sự kiện
            </Link>
            <span>•</span>
            <Link href={`/admin/events/${eventId}/approvals`} className="hover:underline">
              Hàng chờ duyệt
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Danh sách đăng ký
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {eventName} • Tổng cộng <strong>{total}</strong> hồ sơ
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`/api/admin/events/${eventId}/export.xlsx`}
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs"
            style={{ backgroundColor: "#0A2969" }}
          >
            📥 Xuất Excel
          </a>
        </div>
      </div>

      {toast && (
        <div
          role={toast.type === "err" ? "alert" : "status"}
          aria-live="polite"
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Search & Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearchQuery(searchInput.trim());
        }}
        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 md:grid-cols-4 gap-3"
      >
        <div className="md:col-span-2 flex gap-2">
          <input
            type="text"
            aria-label="Tìm họ tên, SĐT, email hoặc mã vé"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm họ tên, SĐT, email hoặc mã vé…"
            className="flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            Tìm
          </button>
        </div>

        <select
          aria-label="Lọc theo Sàn phân phối"
          value={agencyFilter}
          onChange={(e) => {
            setAgencyFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
        >
          <option value="">Tất cả Sàn phân phối</option>
          {agencies.map((ag) => (
            <option key={ag.id} value={ag.id}>
              {ag.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Lọc theo trạng thái đăng ký"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="VALID">Hợp lệ (Đã đăng ký + Đã đến)</option>
          <option value="REGISTERED">Đã có vé (Chưa đến)</option>
          <option value="CHECKED_IN">Đã check-in</option>
          <option value="PENDING_APPROVAL">Chờ duyệt</option>
          <option value="CANCELLED">Đã huỷ</option>
          <option value="REJECTED">Đã từ chối</option>
        </select>
      </form>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs"
        >
          {error}
        </div>
      )}

      {/* Registrations Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4">Người tham dự</th>
                <th className="py-3 px-4">Liên hệ</th>
                <th className="py-3 px-4">Sàn / Loại / Khung giờ</th>
                <th className="py-3 px-4">Mã vé</th>
                <th className="py-3 px-4">Giờ đăng ký</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Đang tải danh sách...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Không có hồ sơ đăng ký nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const badge = STATUS_BADGES[item.status] || {
                    label: item.status,
                    cls: "bg-slate-100 text-slate-700",
                  };
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{item.fullName}</div>
                        <div className="text-[11px] text-slate-400">
                          {item.registrationSource === "WALK_IN"
                            ? "Tại quầy"
                            : item.registrationSource === "ADMIN_IMPORT"
                            ? "Danh sách mời"
                            : "Công khai"}
                          {item.plannedGuestCount > 0 ? ` • +${item.plannedGuestCount} người` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-800">{item.phone}</div>
                        {item.email && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                            {item.email}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{item.agencyName}</div>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span
                            className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                            style={{ backgroundColor: item.attendeeTypeColorHex || "#2563EB" }}
                          >
                            {item.attendeeTypeName}
                          </span>
                          {item.timeSlotLabel && (
                            <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              {item.timeSlotLabel}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {item.ticketCode ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/t/${item.ticketCode}`}
                              target="_blank"
                              className="font-mono font-bold text-blue-900 hover:underline"
                            >
                              {item.ticketCode}
                            </Link>
                            {item.ticketVersion > 1 && (
                              <span
                                title={`Vé đã được cấp lại (lần cấp thứ ${item.ticketVersion})`}
                                className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 bg-amber-50 border border-amber-200 rounded text-amber-800 whitespace-nowrap"
                              >
                                Lần cấp v{item.ticketVersion}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 whitespace-nowrap font-mono">
                        {formatVietnamTimestamp(item.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {item.checkedInAt && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {formatVietnamTimestamp(item.checkedInAt)}
                            {item.checkinMethod ? ` (${item.checkinMethod})` : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openDetail(item)}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
                        >
                          Chi tiết & Thao tác
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > pageSize && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-600">
            <span>
              Trang {page} / {totalPages} (Tổng {total})
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                ← Trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Sau →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail & Operations Modal / Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full overflow-y-auto p-6 shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selected.fullName}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selected.phone}
                  {selected.email ? ` • ${selected.email}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold hover:bg-slate-200 cursor-pointer"
              >
                Đóng ✕
              </button>
            </div>

            {/* Summary Block */}
            <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-xl p-4 text-xs">
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">Sàn phân phối</div>
                <div className="font-semibold text-slate-800">{selected.agencyName}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">Loại khách</div>
                <div className="font-semibold text-slate-800">{selected.attendeeTypeName}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">Mã vé</div>
                <div className="font-mono font-bold text-blue-900">
                  {selected.ticketCode || "Chưa cấp"}
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">Email gần nhất</div>
                <div className="font-semibold text-slate-700">
                  {selected.latestEmail ? `${selected.latestEmail.type} (${selected.latestEmail.status})` : "Chưa gửi"}
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">
                  Người đi cùng dự kiến
                </div>
                <div className="font-semibold text-slate-800">{selected.plannedGuestCount ?? 0}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">
                  Tổng người dự kiến đã đến
                </div>
                <div className="font-semibold text-slate-800">
                  {selected.status === "CHECKED_IN" && selected.checkedInPartySize != null
                    ? selected.checkedInPartySize
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">Khung giờ</div>
                <div className="font-semibold text-slate-800">
                  {selected.timeSlotLabel || "Không phân khung giờ"}
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase font-bold">Giờ đăng ký</div>
                <div className="font-mono font-semibold text-slate-800">
                  {formatVietnamTimestamp(selected.createdAt)}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-slate-400 text-[10px] uppercase font-bold">Lịch sử check-in</div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {selected.checkedInAt ? (
                    <span className="text-emerald-700">
                      ✓ Đã check-in lúc{" "}
                      <span className="font-mono">{formatVietnamTimestamp(selected.checkedInAt)}</span>
                      {selected.checkinMethod ? ` (${selected.checkinMethod})` : ""}
                    </span>
                  ) : (
                    <span className="text-slate-500">Chưa check-in</span>
                  )}
                </div>
              </div>
            </div>

            {/* Custom Fields */}
            {selected.customFields && Object.keys(selected.customFields).length > 0 && (
              <div className="space-y-1.5 text-xs">
                <h3 className="font-bold text-slate-800">Thông tin bổ sung</h3>
                <div className="bg-slate-50 rounded-xl p-3 space-y-1">
                  {Object.entries(selected.customFields).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-slate-500">{k}:</span>
                      <span className="font-semibold text-slate-800">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Admin Manual Check-in (API #12 - ADMIN only) */}
            {isAdmin && selected.status === "REGISTERED" && (
              <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-4 space-y-3 text-xs">
                <h3 className="font-bold text-emerald-950">Check-in hộ (Chỉ Admin)</h3>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ghi chú (tuỳ chọn)
                  </label>
                  <input
                    type="text"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                    placeholder="VD: Đối soát sau mất mạng"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={() =>
                    runAction("Check-in hộ", `/api/admin/registrations/${selected.id}/manual-checkin`, {
                      note: manualNote || undefined,
                    })
                  }
                  className="w-full py-2 rounded-lg font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  {busyAction === "Check-in hộ" ? "Đang xử lý..." : "✓ Xác nhận Check-in hộ"}
                </button>
              </div>
            )}

            {/* Update Party Size After Check-in (API #12 - BTC+) */}
            {canManage && selected.status === "CHECKED_IN" && (
              <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3 text-xs">
                <div>
                  <h3 className="font-bold text-slate-900">Sửa tổng người dự kiến đã đến</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Chỉ áp dụng cho hồ sơ đã check-in. Bắt buộc nhập lý do và lưu vào nhật ký.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tổng số người (≥ 1)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={partySizeInput}
                      onChange={(e) => setPartySizeInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Lý do sửa (bắt buộc) *
                    </label>
                    <input
                      type="text"
                      value={partySizeReason}
                      onChange={(e) => setPartySizeReason(e.target.value)}
                      placeholder="VD: Khách đi thực tế 4 người theo đối soát tại cửa"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!!busyAction || !partySizeReason.trim()}
                  onClick={() =>
                    runAction(
                      "Cập nhật số người",
                      `/api/admin/registrations/${selected.id}/update-party-size`,
                      {
                        checkedInPartySize: Number(partySizeInput),
                        reason: partySizeReason.trim(),
                      }
                    )
                  }
                  className="w-full py-2 rounded-lg font-bold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {busyAction === "Cập nhật số người"
                    ? "Đang lưu..."
                    : "Lưu tổng người dự kiến đã đến"}
                </button>
              </div>
            )}

            {/* Operational Actions (BTC+ API #12) */}
            {canManage && (
              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                <h3 className="font-bold text-slate-900">Thao tác vận hành</h3>
                <div className="flex flex-wrap gap-2">
                  {(selected.status === "REGISTERED" || selected.status === "CHECKED_IN") &&
                    selected.email && (
                      <button
                        type="button"
                        disabled={!!busyAction}
                        onClick={() =>
                          runAction("Gửi lại email thiệp", `/api/admin/registrations/${selected.id}/resend-email`, {
                            type: "INVITATION",
                          })
                        }
                        className="px-3 py-1.5 rounded-lg font-bold bg-blue-50 text-blue-900 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                      >
                        ✉️ Gửi lại thiệp
                      </button>
                    )}

                  {selected.status === "REGISTERED" && (
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => {
                        if (
                          confirm(
                            "Cấp lại mã vé mới sẽ làm mã vé QR cũ mất hiệu lực. Tiếp tục?"
                          )
                        ) {
                          runAction("Cấp lại vé", `/api/admin/registrations/${selected.id}/reissue-ticket`);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg font-bold bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                    >
                      🔄 Cấp lại vé mới
                    </button>
                  )}

                  {(selected.status === "REGISTERED" || selected.status === "PENDING_APPROVAL") && (
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => {
                        const reason = prompt("Nhập lý do huỷ đăng ký (tuỳ chọn):");
                        if (reason === null) return;
                        runAction("Huỷ đăng ký", `/api/admin/registrations/${selected.id}/cancel`, {
                          reason: reason.trim() || undefined,
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg font-bold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                    >
                      ✕ Huỷ đăng ký
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Consent History & Withdrawal (§25.9) */}
            {userRole !== "RECEPTIONIST" && (
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                <div>
                  <h3 className="font-bold text-slate-900">
                    Bằng chứng & Rút đồng ý dữ liệu cá nhân
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Ghi nhận rút đồng ý luôn thêm dòng mới (không sửa bản ghi cũ) và áp dụng ngay.
                  </p>
                </div>

                {/* Current Status + Withdraw Buttons */}
                {canManage && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={consentReason}
                      onChange={(e) => setConsentReason(e.target.value)}
                      placeholder="Lý do / ghi chú yêu cầu rút đồng ý từ khách (tuỳ chọn)"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />

                    {(["LCD_DISPLAY", "MARKETING", "EVENT_PROCESSING"] as const).map((purpose) => {
                      const active = selected.currentConsents?.[purpose];
                      return (
                        <div
                          key={purpose}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100 gap-2"
                        >
                          <div>
                            <div className="font-bold text-slate-800">
                              {PURPOSE_LABELS[purpose]}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Trạng thái hiện tại:{" "}
                              <strong className={active ? "text-emerald-700" : "text-rose-700"}>
                                {active ? "Đang đồng ý" : "Không đồng ý / Đã rút"}
                              </strong>
                            </div>
                          </div>

                          {active && (
                            <button
                              type="button"
                              disabled={!!busyAction}
                              onClick={() => {
                                const isErasure = purpose === "EVENT_PROCESSING";
                                const msg = isErasure
                                  ? "CẢNH BÁO: Rút đồng ý Xử lý dữ liệu bắt buộc sẽ XOÁ SẠCH dữ liệu cá nhân, ảnh và vé của khách theo quy định bảo vệ dữ liệu cá nhân. Xác nhận tiếp tục?"
                                  : `Ghi nhận rút đồng ý "${PURPOSE_LABELS[purpose]}"?`;
                                if (!confirm(msg)) return;
                                runAction(
                                  `Rút ${purpose}`,
                                  `/api/admin/registrations/${selected.id}/consents`,
                                  {
                                    purposeKey: purpose,
                                    reason: consentReason.trim() || undefined,
                                  },
                                  isErasure
                                );
                              }}
                              className="px-2.5 py-1 rounded-lg font-bold text-[11px] bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                            >
                              Rút đồng ý
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Immutable Consent History Log */}
                {selected.consentHistory.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Lịch sử đồng ý ({selected.consentHistory.length} dòng)
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {selected.consentHistory.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between text-[11px] px-2 py-1 rounded bg-slate-50"
                        >
                          <span>
                            <strong>{ch.purposeKey}</strong> ({ch.source}, v{ch.textVersion})
                          </span>
                          <span className={ch.granted ? "text-emerald-700 font-semibold" : "text-rose-700 font-semibold"}>
                            {ch.granted ? "Đồng ý" : ch.source === "ADMIN_RECORD" ? "Rút lại" : "Không đồng ý"} • {formatVietnamTimestamp(ch.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EventRegistrationsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Đang tải…</div>}>
      <EventRegistrationsInner />
    </Suspense>
  );
}
