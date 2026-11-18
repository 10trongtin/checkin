"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

export default function SuperEventDetailPage() {
  const params = useParams();
  const eventId = params.id as string;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  // Registration table filter
  const [regSearch, setRegSearch] = useState("");
  const [regStatus, setRegStatus] = useState("ALL");
  const [agencyId, setAgencyId] = useState("");
  const [subTab, setSubTab] = useState<"regs" | "emails" | "checkins" | "config" | "history">("regs");

  // Single registration inspection modal
  const [regDetail, setRegDetail] = useState<any | null>(null);

  // Edit modal (all fields editable even when OPEN)
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    slug: "",
    location: "",
    capacity: "",
    startsAt: "",
    endsAt: "",
    registrationDeadline: "",
    registrationMode: "OPEN",
    ticketPrefix: "PCT",
    slotsEnabled: false,
    companionsEnabled: false,
    templateKey: "",
    reason: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Close / Cancel modal
  const [closeCancelMode, setCloseCancelMode] = useState<"CLOSE" | "CANCEL" | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);

  // Soft delete / Manual hard delete modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [hardDeleteOpen, setHardDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [regActionBusy, setRegActionBusy] = useState(false);
  const [selectedRegIds, setSelectedRegIds] = useState<string[]>([]);
  const [bulkRejectReason, setBulkRejectReason] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  async function handleBulkRegistrationAction(mode: "APPROVE" | "REJECT") {
    if (selectedRegIds.length === 0) return;
    if (mode === "REJECT" && bulkRejectReason.trim().length < 3) {
      setFeedback({ type: "err", message: "Vui lòng nhập lý do từ chối hàng loạt (>= 3 ký tự)." });
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    try {
      const endpoint =
        mode === "APPROVE"
          ? "/api/super/registrations/bulk-approve"
          : "/api/super/registrations/bulk-reject";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registrationIds: selectedRegIds,
          reason: mode === "REJECT" ? bulkRejectReason.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Thao tác hàng loạt thất bại");
      const d = json.data;
      setFeedback({
        type: d.failed > 0 ? "err" : "ok",
        message: `Đã xử lý ${d.total} đăng ký: ${d.succeeded} thành công, ${d.failed} lỗi.`,
      });
      setSelectedRegIds([]);
      setBulkRejectReason("");
      await loadDetail();
    } catch (e: any) {
      setFeedback({ type: "err", message: e?.message || "Lỗi xử lý hàng loạt" });
    } finally {
      setBulkBusy(false);
    }
  }

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (regSearch.trim()) qs.set("regSearch", regSearch.trim());
      if (regStatus !== "ALL") qs.set("regStatus", regStatus);
      if (agencyId) qs.set("agencyId", agencyId);
      const res = await fetch(`/api/super/events/${eventId}?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không tải được chi tiết sự kiện");
      setData(json);
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [eventId, regSearch, regStatus, agencyId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  function openEditModal() {
    if (!data?.event) return;
    const ev = data.event;
    setEditForm({
      name: ev.name || "",
      slug: ev.slug || "",
      location: ev.location || "",
      capacity: ev.capacity !== null && ev.capacity !== undefined ? String(ev.capacity) : "",
      startsAt: ev.startsAt ? ev.startsAt.slice(0, 16) : "",
      endsAt: ev.endsAt ? ev.endsAt.slice(0, 16) : "",
      registrationDeadline: ev.registrationDeadline ? ev.registrationDeadline.slice(0, 16) : "",
      registrationMode: ev.registrationMode || "OPEN",
      ticketPrefix: ev.ticketPrefix || "PCT",
      slotsEnabled: Boolean(ev.slotsEnabled),
      companionsEnabled: Boolean(ev.companionsEnabled),
      templateKey: ev.invitationConfig?.templateKey || "",
      reason: "",
    });
    setEditOpen(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setSavingEdit(true);
    setFeedback(null);
    try {
      const ev = data.event;
      const nextInvitation = editForm.templateKey.trim()
        ? { ...(ev.invitationConfig || {}), templateKey: editForm.templateKey.trim() }
        : ev.invitationConfig;

      const res = await fetch(`/api/super/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editForm.name,
          slug: editForm.slug,
          location: editForm.location,
          capacity: editForm.capacity.trim() === "" ? null : Number(editForm.capacity),
          startsAt: editForm.startsAt ? new Date(editForm.startsAt).toISOString() : undefined,
          endsAt: editForm.endsAt ? new Date(editForm.endsAt).toISOString() : undefined,
          registrationDeadline: editForm.registrationDeadline
            ? new Date(editForm.registrationDeadline).toISOString()
            : undefined,
          registrationMode: editForm.registrationMode,
          ticketPrefix: editForm.ticketPrefix,
          slotsEnabled: editForm.slotsEnabled,
          companionsEnabled: editForm.companionsEnabled,
          invitationConfig: nextInvitation,
          reason: editForm.reason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể lưu thay đổi sự kiện");
      setEditOpen(false);
      setFeedback({
        type: "ok",
        message: `Đã cập nhật sự kiện (chỉ áp dụng cho đăng ký mới, ghi audit & báo email tới ${json.emailNotificationStatus?.sent ?? 0}/${json.emailNotificationStatus?.attempted ?? 0} địa chỉ Admin tenant).`,
      });
      await loadDetail();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCloseOrCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!closeCancelMode) return;
    setSubmittingAction(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/events/${eventId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: closeCancelMode, reason: actionReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Thao tác thất bại");
      setCloseCancelMode(null);
      setActionReason("");
      setFeedback({
        type: "ok",
        message:
          closeCancelMode === "CANCEL"
            ? `Đã HUỶ sự kiện (${json.cancelledRegistrationsCount} vé chuyển CANCELLED, đã báo Admin tenant).`
            : "Đã ĐÓNG đăng ký sự kiện (vé cũ giữ nguyên, đã báo Admin tenant).",
      });
      await loadDetail();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleSoftDelete(e: React.FormEvent) {
    e.preventDefault();
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/events/${eventId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: deleteReason, confirmName }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể xoá sự kiện");
      setDeleteOpen(false);
      setDeleteReason("");
      setConfirmName("");
      setFeedback({
        type: "ok",
        message: "Đã xoá mềm sự kiện (DELETED). Có thể khôi phục trong vòng 30 ngày.",
      });
      await loadDetail();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestore() {
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/events/${eventId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESTORE",
          reason: "Super Admin khôi phục sự kiện từ trang chi tiết",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể khôi phục");
      setFeedback({ type: "ok", message: "Đã khôi phục sự kiện và báo Admin tenant." });
      await loadDetail();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    }
  }

  async function inspectRegistration(regId: string) {
    try {
      const res = await fetch(`/api/super/events/${eventId}/registrations/${regId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không tải được chi tiết đăng ký");
      setRegDetail(json);
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    }
  }

  async function handleRegAction(
    regId: string,
    action: "APPROVE" | "REJECT" | "CANCEL" | "REISSUE_TICKET" | "MANUAL_CHECKIN" | "UPDATE_PARTY_SIZE"
  ) {
    let reason = "";
    let partySize: number | undefined;
    if (action === "REJECT" || action === "CANCEL") {
      const promptVal = window.prompt("Nhập lý do thực hiện (tuỳ chọn/khuyến nghị):", "");
      if (promptVal === null) return;
      reason = promptVal;
    } else if (action === "UPDATE_PARTY_SIZE") {
      const sizeVal = window.prompt("Nhập tổng số người thực tế đã đến (bao gồm khách chính):", "1");
      if (!sizeVal) return;
      partySize = Number(sizeVal);
      if (!Number.isInteger(partySize) || partySize < 1) {
        setFeedback({ type: "err", message: "Số người đến phải là số nguyên >= 1." });
        return;
      }
      reason = window.prompt("Lý do điều chỉnh số người đến:", "Super Admin điều chỉnh theo thực tế") || "";
    }

    setRegActionBusy(true);
    try {
      const res = await fetch(`/api/super/events/${eventId}/registrations/${regId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason, partySize }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể thao tác với đăng ký");
      setFeedback({ type: "ok", message: `Đã thực hiện thao tác ${action} thành công (đã ghi Audit Log).` });
      await Promise.all([loadDetail(), inspectRegistration(regId)]);
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setRegActionBusy(false);
    }
  }

  async function handleHardDelete(e: React.FormEvent) {
    e.preventDefault();
    setDeleting(true);
    try {
      const res = await fetch(`/api/super/events/${eventId}/hard-delete`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: deleteReason, confirmName }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể xoá cứng sự kiện");
      setHardDeleteOpen(false);
      setData(null);
      setFeedback({ type: "ok", message: `Đã xoá cứng sự kiện "${json.eventName}". Audit Log vẫn được bảo toàn.` });
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setDeleting(false);
    }
  }

  if (loading && !data) {
    return <div className="p-8 text-center text-xs text-slate-500">Đang tải chi tiết sự kiện…</div>;
  }

  if (!data?.event) {
    return (
      <div className="p-8 space-y-4">
        <Link href="/super?tab=events" className="text-xs font-bold text-blue-900 hover:underline">
          ← Quay lại danh sách sự kiện
        </Link>
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {feedback?.message || "Không tìm thấy sự kiện."}
        </div>
      </div>
    );
  }

  const ev = data.event;
  const dash = data.dashboard;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 text-xs">
      {/* Header & Direct Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-slate-500 mb-1">
            <Link href="/super?tab=events" className="font-bold text-blue-900 hover:underline">
              ← Toàn bộ sự kiện
            </Link>
            <span>/</span>
            <Link href={`/super/tenants/${ev.tenantId}`} className="font-semibold hover:underline">
              {ev.tenantName}
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {ev.name}{" "}
            <span className="ml-2 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-800">
              {ev.status}
            </span>
            {ev.cancelledAt && (
              <span className="ml-2 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                ĐÃ HUỶ
              </span>
            )}
          </h1>
          <p className="text-slate-500 mt-1">
            Slug: <code>{ev.slug}</code> · {formatVietnamTimestamp(ev.startsAt)} →{" "}
            {formatVietnamTimestamp(ev.endsAt)} · {ev.location}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ev.status !== "DELETED" ? (
            <>
              <button
                type="button"
                onClick={openEditModal}
                className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer"
                style={{ backgroundColor: "#0A2969" }}
              >
                Sửa sự kiện
              </button>
              <button
                type="button"
                onClick={() => {
                  setCloseCancelMode("CLOSE");
                  setActionReason("");
                }}
                className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 font-bold cursor-pointer"
              >
                Đóng đăng ký
              </button>
              <button
                type="button"
                onClick={() => {
                  setCloseCancelMode("CANCEL");
                  setActionReason("");
                }}
                className="px-3.5 py-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-800 font-bold cursor-pointer"
              >
                Huỷ sự kiện
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteOpen(true);
                  setDeleteReason("");
                  setConfirmName("");
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer"
              >
                Xoá mềm
              </button>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              {ev.canRestore && (
                <button
                  type="button"
                  onClick={handleRestore}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
                >
                  Khôi phục sự kiện (trong 30 ngày)
                </button>
              )}
              {ev.canHardDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setHardDeleteOpen(true);
                    setDeleteReason("");
                    setConfirmName("");
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Xoá cứng vĩnh viễn
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Clickable Dashboard KPIs + Agency Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setRegStatus("VALID");
            setSubTab("regs");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-blue-500 cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase text-slate-500">Đã đăng ký hợp lệ</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{dash.registered}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setRegStatus("CHECKED_IN");
            setSubTab("regs");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-emerald-500 cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase text-slate-500">Đã check-in</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{dash.checkedIn}</div>
          <div className="text-[11px] text-slate-500">
            Tỉ lệ: {dash.attendanceRatePct !== null ? `${dash.attendanceRatePct}%` : "—"} · Tổng người đến:{" "}
            {dash.totalPeopleArrived}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setRegStatus("PENDING_APPROVAL");
            setSubTab("regs");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-amber-500 cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase text-slate-500">Chờ duyệt</div>
          <div className="text-2xl font-black text-amber-700 mt-1">{dash.pendingApproval}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setRegStatus("CANCELLED");
            setSubTab("regs");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-rose-500 cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase text-slate-500">Đã huỷ</div>
          <div className="text-2xl font-black text-rose-700 mt-1">{dash.cancelled}</div>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { key: "regs", label: `Danh sách đăng ký (${data.registrations.length})` },
            { key: "emails", label: `Lịch sử Email (${data.emailLogs.length})` },
            { key: "checkins", label: `Lịch sử Check-in (${data.checkinHistory.length})` },
            { key: "config", label: "Cấu hình, Trường & Sàn" },
            { key: "history", label: `Lịch sử can thiệp Super Admin (${data.superInterventions.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSubTab(t.key)}
            className={`px-3.5 py-2 rounded-xl font-bold cursor-pointer ${
              subTab === t.key
                ? "text-white"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
            style={subTab === t.key ? { backgroundColor: "#0A2969" } : undefined}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SubTab: Registrations + SĐT/Email + Clickable Inspection */}
      {subTab === "regs" && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3">
            <input
              type="search"
              value={regSearch}
              onChange={(e) => setRegSearch(e.target.value)}
              placeholder="Tìm tên khách, SĐT, email, mã vé…"
              className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
            />
            <select
              value={regStatus}
              onChange={(e) => setRegStatus(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
            >
              <option value="ALL">Mọi trạng thái</option>
              <option value="VALID">Hợp lệ (REGISTERED + CHECKED_IN)</option>
              <option value="CHECKED_IN">CHECKED_IN</option>
              <option value="REGISTERED">REGISTERED</option>
              <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
            <select
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Tất cả Sàn</option>
              {data.agencies.map((a: any) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          {selectedRegIds.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-blue-950">
                Đã chọn {selectedRegIds.length} đăng ký
              </span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkRegistrationAction("APPROVE")}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold disabled:opacity-50"
              >
                Duyệt hàng loạt
              </button>
              <input
                type="text"
                value={bulkRejectReason}
                onChange={(e) => setBulkRejectReason(e.target.value)}
                placeholder="Lý do từ chối hàng loạt..."
                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white min-w-[200px]"
              />
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkRegistrationAction("REJECT")}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold disabled:opacity-50"
              >
                Từ chối hàng loạt
              </button>
              <button
                type="button"
                onClick={() => setSelectedRegIds([])}
                className="ml-auto text-slate-600 underline"
              >
                Bỏ chọn
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả đăng ký"
                      checked={
                        data.registrations.length > 0 &&
                        data.registrations.every((r: any) => selectedRegIds.includes(r.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedRegIds(data.registrations.slice(0, 100).map((r: any) => r.id));
                        } else {
                          setSelectedRegIds([]);
                        }
                      }}
                    />
                  </th>
                  <th className="py-2.5 px-4">Khách hàng (SĐT / Email)</th>
                  <th className="py-2.5 px-4">Mã vé</th>
                  <th className="py-2.5 px-4">Sàn / Loại</th>
                  <th className="py-2.5 px-4">Trạng thái</th>
                  <th className="py-2.5 px-4 text-right">Chi tiết (có audit)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.registrations.map((r: any) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${r.fullName}`}
                        checked={selectedRegIds.includes(r.id)}
                        onChange={(e) => {
                          setSelectedRegIds((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, r.id])).slice(0, 100)
                              : prev.filter((id) => id !== r.id)
                          );
                        }}
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-bold text-slate-900">{r.fullName}</div>
                      <div className="text-[11px] text-slate-600">
                        {r.phone} · {r.email}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <code>{r.ticketCode || "—"}</code>
                    </td>
                    <td className="py-2.5 px-4 text-[11px]">
                      <div>{r.agencyName}</div>
                      <div className="text-slate-500">{r.attendeeTypeName}</div>
                    </td>
                    <td className="py-2.5 px-4 font-bold">{r.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => inspectRegistration(r.id)}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 font-bold cursor-pointer"
                      >
                        Xem hồ sơ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubTab: Email Logs */}
      {subTab === "emails" && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-2.5 px-4">Thời gian</th>
                <th className="py-2.5 px-4">Người nhận</th>
                <th className="py-2.5 px-4">Loại / Trạng thái</th>
                <th className="py-2.5 px-4">Lỗi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.emailLogs.map((el: any) => (
                <tr key={el.id}>
                  <td className="py-2.5 px-4 text-slate-500">{formatVietnamTimestamp(el.createdAt)}</td>
                  <td className="py-2.5 px-4">{el.toEmail}</td>
                  <td className="py-2.5 px-4 font-bold">
                    {el.type} · {el.status}
                  </td>
                  <td className="py-2.5 px-4 text-rose-700">{el.errorMessage || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SubTab: Checkin History */}
      {subTab === "checkins" && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <th className="py-2.5 px-4">Thời gian check-in</th>
                <th className="py-2.5 px-4">Khách / Mã vé</th>
                <th className="py-2.5 px-4">Phương thức / Người quét</th>
                <th className="py-2.5 px-4">Tổng người đến</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.checkinHistory.map((c: any) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-4 text-slate-600">{formatVietnamTimestamp(c.checkedInAt)}</td>
                  <td className="py-2.5 px-4">
                    <strong>{c.fullName}</strong> ({c.ticketCode})
                  </td>
                  <td className="py-2.5 px-4">
                    {c.checkinMethod || "QR"} · {c.checkedInByName || "—"}
                  </td>
                  <td className="py-2.5 px-4 font-bold">{c.checkedInPartySize ?? 1}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SubTab: Full Config & Agency Breakdown */}
      {subTab === "config" && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Báo cáo theo Sàn (bấm để lọc)</h3>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2 px-3">Sàn</th>
                  <th className="py-2 px-3">Đã đăng ký</th>
                  <th className="py-2 px-3">Đã đến</th>
                  <th className="py-2 px-3">Tỉ lệ đến</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dash.agencyBreakdown.map((ab: any) => (
                  <tr key={ab.agencyId}>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAgencyId(ab.agencyId);
                          setSubTab("regs");
                        }}
                        className="font-bold text-blue-900 hover:underline cursor-pointer"
                      >
                        {ab.agencyName}
                      </button>
                    </td>
                    <td className="py-2 px-3">{ab.registeredCount}</td>
                    <td className="py-2 px-3">{ab.checkedInCount}</td>
                    <td className="py-2 px-3 font-bold">
                      {ab.attendanceRatePct !== null ? `${ab.attendanceRatePct}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Cấu hình chi tiết sự kiện</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
              <div>
                <strong>Link hiệu lực:</strong>{" "}
                <code>{data.effectiveUrls?.effectivePublicUrl || "—"}</code>
              </div>
              <div>
                <strong>Chế độ đăng ký:</strong> {ev.registrationMode} ·{" "}
                <strong>Mẫu thiệp:</strong> {ev.invitationConfig?.templateKey || "Mặc định"}
              </div>
              <div>
                <strong>Khung giờ:</strong> {ev.slotsEnabled ? `Bật (${data.timeSlots.length})` : "Tắt"} ·{" "}
                <strong>Đi cùng:</strong> {ev.companionsEnabled ? "Bật" : "Tắt"}
              </div>
              <div>
                <strong>Nhắc lịch:</strong> {JSON.stringify(ev.reminderConfig || {})}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SubTab: Super Admin Intervention History Block (§10.8 Group 10) */}
      {subTab === "history" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Lịch sử can thiệp của Super Admin</h3>
          <div className="space-y-2">
            {data.superInterventions.map((item: any) => (
              <div key={item.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>
                    <code>{item.action}</code> — {item.actorName || item.actorEmail || "Super Admin"}
                  </span>
                  <span className="text-slate-500">{formatVietnamTimestamp(item.createdAt)}</span>
                </div>
                <pre className="text-slate-600 mt-1.5 whitespace-pre-wrap break-words font-mono text-[11px] bg-white border border-slate-200 rounded-lg p-2.5 overflow-x-auto">
                  {JSON.stringify(item.detail || {}, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Edit ANY field (even when OPEN) */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-bold text-slate-900">
              Sửa sự kiện ({ev.status}) — Toàn quyền Super Admin
            </h3>
            {ev.status === "OPEN" && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                Sự kiện đang OPEN: Thay đổi cấu hình chỉ áp dụng cho đăng ký mới, đăng ký cũ giữ nguyên. Hệ
                thống tự ghi Audit Log và gửi email báo Admin tổ chức.
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên sự kiện *</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Slug *</label>
                <input
                  type="text"
                  required
                  value={editForm.slug}
                  onChange={(e) => setEditForm({ ...editForm, slug: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Địa điểm *</label>
                <input
                  type="text"
                  required
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sức chứa (trống = ∞)</label>
                <input
                  type="number"
                  min={1}
                  value={editForm.capacity}
                  onChange={(e) => setEditForm({ ...editForm, capacity: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Chế độ đăng ký</label>
                <select
                  value={editForm.registrationMode}
                  onChange={(e) => setEditForm({ ...editForm, registrationMode: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="APPROVAL">APPROVAL</option>
                  <option value="INVITE_ONLY">INVITE_ONLY</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mã mẫu thiệp</label>
                <input
                  type="text"
                  value={editForm.templateKey}
                  onChange={(e) => setEditForm({ ...editForm, templateKey: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Lý do chỉnh sửa (tuỳ chọn)</label>
                <input
                  type="text"
                  value={editForm.reason}
                  onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                  placeholder="Ghi chú sẽ lưu audit và gửi kèm email báo tenant..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl text-white font-bold cursor-pointer"
                style={{ backgroundColor: "#0A2969" }}
              >
                {savingEdit ? "Đang lưu…" : "Lưu thay đổi & báo Admin tenant"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Close or Cancel Event */}
      {closeCancelMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCloseOrCancel} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              {closeCancelMode === "CANCEL"
                ? `Huỷ sự kiện "${ev.name}"`
                : `Đóng đăng ký sự kiện "${ev.name}"`}
            </h3>
            <p className="text-slate-600">
              {closeCancelMode === "CANCEL"
                ? "Toàn bộ vé đã phát hành sẽ vô hiệu và chuyển trạng thái CANCELLED."
                : "Sự kiện chuyển CLOSED. Khách đã đăng ký hợp lệ vẫn giữ nguyên vé."}
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Bắt buộc nhập lý do (≥5 ký tự) *</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloseCancelMode(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Huỷ bỏ
              </button>
              <button
                type="submit"
                disabled={submittingAction}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer"
              >
                {submittingAction ? "Đang xử lý…" : "Xác nhận thực hiện"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Soft Delete Event (Reason + Exact Name Match) */}
      {deleteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSoftDelete} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-rose-800">Xoá mềm sự kiện (DELETED)</h3>
            {ev.status === "OPEN" ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                Không thể xoá sự kiện đang OPEN! Vui lòng Đóng đăng ký hoặc Huỷ sự kiện trước khi xoá.
              </div>
            ) : (
              <>
                <p className="text-slate-600">
                  Sự kiện sẽ ẩn khỏi Tenant Portal, vé chuyển CANCELLED và có thể khôi phục trong vòng 30 ngày.
                </p>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Lý do xoá (≥5 ký tự) *</label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Gõ đúng tên sự kiện (<code>{ev.name}</code>) để xác nhận *
                  </label>
                  <input
                    type="text"
                    required
                    value={confirmName}
                    onChange={(e) => setConfirmName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Đóng
              </button>
              {ev.status !== "OPEN" && (
                <button
                  type="submit"
                  disabled={deleting || confirmName.trim() !== ev.name.trim()}
                  className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  {deleting ? "Đang xoá…" : "Xác nhận xoá mềm"}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modal: Single Registration Full Inspection */}
      {regDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <h3 className="text-base font-bold text-slate-900">{regDetail.registration.fullName}</h3>
              <button
                type="button"
                onClick={() => setRegDetail(null)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <div className="space-y-1 text-slate-700">
              <div>SĐT: <strong>{regDetail.registration.phone}</strong> · Email: <strong>{regDetail.registration.email}</strong></div>
              <div>
                Mã vé: <code>{regDetail.registration.ticketCode || "—"}</code> · Trạng thái:{" "}
                <strong>{regDetail.registration.status}</strong> · Số người đến:{" "}
                <strong>{regDetail.registration.checkedInPartySize ?? "—"}</strong>
              </div>
              <div>Dữ liệu custom: <code>{JSON.stringify(regDetail.registration.customFields || {})}</code></div>
            </div>
            {/* §11 Super Admin Registration Operations */}
            <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
              {regDetail.registration.status === "PENDING_APPROVAL" && (
                <>
                  <button
                    type="button"
                    disabled={regActionBusy}
                    onClick={() => handleRegAction(regDetail.registration.id, "APPROVE")}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Duyệt đăng ký
                  </button>
                  <button
                    type="button"
                    disabled={regActionBusy}
                    onClick={() => handleRegAction(regDetail.registration.id, "REJECT")}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Từ chối
                  </button>
                </>
              )}
              {regDetail.registration.status === "REGISTERED" && (
                <>
                  <button
                    type="button"
                    disabled={regActionBusy}
                    onClick={() => handleRegAction(regDetail.registration.id, "MANUAL_CHECKIN")}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Check-in hộ
                  </button>
                  <button
                    type="button"
                    disabled={regActionBusy}
                    onClick={() => handleRegAction(regDetail.registration.id, "REISSUE_TICKET")}
                    className="px-3 py-1.5 rounded-lg bg-blue-900 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Cấp lại vé
                  </button>
                  <button
                    type="button"
                    disabled={regActionBusy}
                    onClick={() => handleRegAction(regDetail.registration.id, "CANCEL")}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Huỷ đăng ký
                  </button>
                </>
              )}
              {regDetail.registration.status === "CHECKED_IN" && (
                <button
                  type="button"
                  disabled={regActionBusy}
                  onClick={() => handleRegAction(regDetail.registration.id, "UPDATE_PARTY_SIZE")}
                  className="px-3 py-1.5 rounded-lg bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  Sửa số người đến
                </button>
              )}
            </div>
            <div className="pt-2 border-t border-slate-200">
              <div className="font-bold text-slate-800 mb-1">Email logs ({regDetail.emailLogs.length})</div>
              {regDetail.emailLogs.map((el: any) => (
                <div key={el.id} className="text-[11px] text-slate-600">
                  {el.type} · {el.status} · {el.errorMessage || "OK"}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Manual Hard Delete (>30d expired DELETED event — §21) */}
      {hardDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleHardDelete} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-rose-800">Xoá cứng sự kiện vĩnh viễn</h3>
            <p className="text-slate-600">
              Sự kiện đã hết hạn khôi phục 30 ngày. Xác nhận xoá vĩnh viễn sự kiện <strong>{ev.name}</strong> (Audit Log vẫn giữ nguyên).
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lý do xoá cứng (≥5 ký tự) *</label>
              <input
                type="text"
                required
                minLength={5}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Gõ đúng tên sự kiện (<code>{ev.name}</code>) *
              </label>
              <input
                type="text"
                required
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHardDeleteOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={deleting || confirmName.trim() !== ev.name.trim() || deleteReason.trim().length < 5}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-40"
              >
                {deleting ? "Đang xoá…" : "Xác nhận xoá cứng"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
