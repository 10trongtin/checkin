"use client";

import React, { useCallback, useEffect, useState } from "react";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

export function CommsSection({
  tenants,
  plans,
  onFeedback,
}: {
  tenants: Array<{ id: string; name: string; slug: string }>;
  plans: Array<{ key: string; name: string }>;
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [supportRequests, setSupportRequests] = useState<any[]>([]);
  const [supportStatusFilter, setSupportStatusFilter] = useState<"ALL" | "OPEN" | "IN_PROGRESS" | "RESOLVED">("ALL");
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [annForm, setAnnForm] = useState({
    targetScope: "ALL",
    targetPlanKey: "",
    targetTenantId: "",
    severity: "INFO",
    title: "",
    content: "",
  });
  const [supForm, setSupForm] = useState({
    tenantId: "",
    subject: "",
    description: "",
    channel: "EMAIL",
    priority: "NORMAL",
  });

  const loadComms = useCallback(async () => {
    try {
      const ticketsUrl =
        supportStatusFilter !== "ALL"
          ? `/api/super/support-tickets?status=${encodeURIComponent(supportStatusFilter)}`
          : "/api/super/support-tickets";
      const [annRes, ticRes] = await Promise.all([
        fetch("/api/super/announcements"),
        fetch(ticketsUrl),
      ]);
      const [annJson, ticJson] = await Promise.all([annRes.json(), ticRes.json()]);
      if (annRes.ok) setAnnouncements(annJson.announcements || []);
      if (ticRes.ok) {
        const nextTickets = ticJson.tickets || [];
        setSupportRequests(nextTickets);
        setSelectedTicket((prev: any) =>
          prev ? nextTickets.find((t: any) => t.id === prev.id) || prev : null
        );
      }
    } catch {
      // ignore
    }
  }, [supportStatusFilter]);

  useEffect(() => {
    loadComms();
  }, [loadComms]);

  async function handleCreateAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/super/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: annForm.targetScope === "TENANT" ? annForm.targetTenantId : null,
          planTarget: annForm.targetScope === "PLAN" ? annForm.targetPlanKey : null,
          severity: annForm.severity,
          title: annForm.title,
          body: annForm.content,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể gửi thông báo");
      setAnnForm({
        targetScope: "ALL",
        targetPlanKey: "",
        targetTenantId: "",
        severity: "INFO",
        title: "",
        content: "",
      });
      onFeedback({ type: "ok", message: "Đã phát hành thông báo tới cổng Admin của khách thuê." });
      await loadComms();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleToggleAnnouncement(id: string, isActive: boolean) {
    try {
      const res = await fetch(
        isActive ? "/api/super/announcements" : "/api/super/announcements",
        {
          method: isActive ? "PATCH" : "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(isActive ? { id, isActive: true } : { id }),
        }
      );
      if (!res.ok) throw new Error("Lỗi cập nhật thông báo");
      await loadComms();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleCreateSupport(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/super/support-tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: supForm.tenantId,
          title: supForm.subject,
          content: supForm.description,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi ghi nhận yêu cầu");
      setSupForm({ tenantId: "", subject: "", description: "", channel: "EMAIL", priority: "NORMAL" });
      onFeedback({ type: "ok", message: "Đã ghi nhận yêu cầu hỗ trợ." });
      await loadComms();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleSupportStatus(id: string, status: string) {
    try {
      const res = await fetch("/api/super/support-tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error?.message || "Lỗi cập nhật trạng thái");
      onFeedback({ type: "ok", message: "Đã cập nhật trạng thái phiếu hỗ trợ." });
      await loadComms();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  return (
    <div className="space-y-6 text-xs">
      <div>
        <h2 className="text-lg font-bold text-slate-900">8. Hỗ trợ &amp; Truyền thông</h2>
        <p className="text-slate-500">
          Phát thông báo vào Admin Portal của tổ chức và quản lý phiếu yêu cầu hỗ trợ (§10.8 Nhóm 8).
        </p>
      </div>
      {/* Broadcast / Targeted Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleCreateAnnouncement}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">Phát thông báo vào Admin Portal</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Phạm vi</label>
              <select
                value={annForm.targetScope}
                onChange={(e) => setAnnForm({ ...annForm, targetScope: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">Toàn bộ tổ chức</option>
                <option value="PLAN">Theo gói dịch vụ</option>
                <option value="TENANT">1 tổ chức cụ thể</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mức độ</label>
              <select
                value={annForm.severity}
                onChange={(e) => setAnnForm({ ...annForm, severity: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
              >
                <option value="INFO">Thông tin (INFO)</option>
                <option value="WARNING">Lưu ý (WARNING)</option>
                <option value="URGENT">Khẩn cấp (URGENT)</option>
              </select>
            </div>
          </div>

          {annForm.targetScope === "PLAN" && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Chọn gói *</label>
              <select
                required
                value={annForm.targetPlanKey}
                onChange={(e) => setAnnForm({ ...annForm, targetPlanKey: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Chọn gói --</option>
                {plans.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.key} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {annForm.targetScope === "TENANT" && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Chọn tổ chức *</label>
              <select
                required
                value={annForm.targetTenantId}
                onChange={(e) => setAnnForm({ ...annForm, targetTenantId: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Chọn tổ chức --</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tiêu đề *</label>
            <input
              type="text"
              required
              value={annForm.title}
              onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nội dung *</label>
            <textarea
              required
              rows={2}
              value={annForm.content}
              onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })}
              className="w-full p-2.5 rounded-lg border border-slate-300"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            Đăng thông báo
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Thông báo đã phát ({announcements.length})</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {announcements.map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl border border-slate-200 flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">
                    [{a.severity}] {a.title}
                  </div>
                  <div className="text-slate-600">{a.content || a.body}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Phạm vi: {a.targetScope}
                    {a.targetPlanKey ? ` (${a.targetPlanKey})` : ""}
                    {a.targetTenantName ? ` (${a.targetTenantName})` : ""} · {formatVietnamTimestamp(a.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleAnnouncement(a.id, !a.isActive)}
                  className="px-2 py-1 rounded-lg border border-slate-200 font-semibold shrink-0 cursor-pointer"
                >
                  {a.isActive ? "Đang bật" : "Đã tắt"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Support Requests Tracker */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Ghi nhận yêu cầu hỗ trợ ngoài hệ thống</h3>
        <form onSubmit={handleCreateSupport} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tổ chức *</label>
            <select
              required
              value={supForm.tenantId}
              onChange={(e) => setSupForm({ ...supForm, tenantId: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">-- Chọn --</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.slug})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tiêu đề *</label>
            <input
              type="text"
              required
              value={supForm.subject}
              onChange={(e) => setSupForm({ ...supForm, subject: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Mô tả ngắn *</label>
            <input
              type="text"
              required
              value={supForm.description}
              onChange={(e) => setSupForm({ ...supForm, description: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <button
            type="submit"
            className="h-9 px-4 rounded-xl text-white font-bold cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            + Tạo phiếu hỗ trợ
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 space-y-3" data-testid="support-tickets-section">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900">
              Danh sách phiếu hỗ trợ ({supportRequests.length})
            </h4>
            <div className="flex items-center gap-2">
              <label htmlFor="support-tickets-status-filter" className="text-[11px] font-semibold text-slate-600">
                Lọc trạng thái:
              </label>
              <select
                id="support-tickets-status-filter"
                data-testid="support-tickets-status-filter"
                value={supportStatusFilter}
                onChange={(e) => setSupportStatusFilter(e.target.value as any)}
                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="OPEN">OPEN</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>
          </div>

          {supportRequests.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-slate-500">
              Không tìm thấy phiếu hỗ trợ nào.
            </div>
          ) : (
            <div className="space-y-2">
              {supportRequests.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(s)}
                    className="text-left flex-1 min-w-[220px] cursor-pointer"
                  >
                    <div className="font-bold text-slate-900">
                      {s.tenantName || "Tổ chức"} — {s.subject || s.title}
                    </div>
                    <div className="text-slate-600 line-clamp-1">{s.description || s.content}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Tạo lúc {formatVietnamTimestamp(s.createdAt)} · Kênh {s.channel || "EMAIL"} · Ưu tiên{" "}
                      {s.priority || "NORMAL"}
                    </div>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`support-ticket-detail-btn-${s.id}`}
                      onClick={() => setSelectedTicket(s)}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Xem chi tiết
                    </button>
                    <select
                      aria-label={`Trạng thái phiếu ${s.subject || s.title}`}
                      value={s.status}
                      onChange={(e) => handleSupportStatus(s.id, e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="RESOLVED">RESOLVED</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Support Ticket Detail Modal (FIX-03) */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-ticket-detail-title"
            data-testid="support-ticket-detail-modal"
            className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Phiếu hỗ trợ #{selectedTicket.id}
                </div>
                <h4 id="support-ticket-detail-title" className="text-sm font-bold text-slate-900 mt-0.5">
                  {selectedTicket.subject || selectedTicket.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3 border border-slate-100">
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Tổ chức</div>
                <div className="font-bold text-slate-900">{selectedTicket.tenantName || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Trạng thái</div>
                <select
                  value={selectedTicket.status}
                  onChange={(e) => handleSupportStatus(selectedTicket.id, e.target.value)}
                  className="mt-0.5 h-7 px-2 rounded-lg border border-slate-300 bg-white font-bold text-slate-900"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="RESOLVED">RESOLVED</option>
                </select>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Kênh tiếp nhận</div>
                <div className="font-semibold text-slate-800">{selectedTicket.channel || "EMAIL"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Mức ưu tiên</div>
                <div className="font-semibold text-slate-800">{selectedTicket.priority || "NORMAL"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Tạo lúc</div>
                <div className="text-slate-700">
                  {selectedTicket.createdAt ? formatVietnamTimestamp(selectedTicket.createdAt) : "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Cập nhật gần nhất</div>
                <div className="text-slate-700">
                  {selectedTicket.updatedAt ? formatVietnamTimestamp(selectedTicket.updatedAt) : "—"}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[11px] text-slate-500 font-semibold">Thời điểm xử lý xong</div>
                <div className="text-slate-700">
                  {selectedTicket.resolvedAt
                    ? formatVietnamTimestamp(selectedTicket.resolvedAt)
                    : "Chưa xử lý xong"}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1">Nội dung chi tiết</div>
              <div className="p-3 rounded-xl border border-slate-200 bg-white text-slate-800 whitespace-pre-wrap leading-relaxed">
                {selectedTicket.description || selectedTicket.content || "Không có mô tả."}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BreakGlassSection({
  tenants,
  onFeedback,
}: {
  tenants: Array<{ id: string; name: string; slug: string }>;
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [sessions, setSessions] = useState<any[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [reason, setReason] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [starting, setStarting] = useState(false);

  // Single-record lookup
  const [lookupMode, setLookupMode] = useState<"ticketCode" | "email">("ticketCode");
  const [lookupValue, setLookupValue] = useState("");
  const [lookupResult, setLookupResult] = useState<any | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/super/break-glass");
      const json = await res.json();
      if (res.ok) setSessions(json.sessions || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const activeSession = sessions.find((s) => s.isActive) || null;

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    setStarting(true);
    try {
      const res = await fetch("/api/super/break-glass", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, reason, durationMinutes }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể mở phiên hỗ trợ");
      setReason("");
      setLookupResult(null);
      onFeedback({
        type: "ok",
        message: `Đã mở phiên Break-glass (tối đa ${durationMinutes} phút) và gửi email thông báo tới ${
          json.emailNotificationStatus?.attempted ?? 0
        } địa chỉ Admin/liên hệ của tổ chức.`,
      });
      await loadSessions();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setStarting(false);
    }
  }

  async function handleEnd(sessionId: string) {
    try {
      const res = await fetch("/api/super/break-glass", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "end", sessionId }),
      });
      if (!res.ok) throw new Error("Lỗi đóng phiên Break-glass");
      setLookupResult(null);
      onFeedback({ type: "ok", message: "Đã đóng phiên Break-glass." });
      await loadSessions();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleSingleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSession) return;
    setLookingUp(true);
    try {
      const res = await fetch("/api/super/break-glass/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: activeSession.id,
          [lookupMode]: lookupValue,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tra cứu");
      setLookupResult(json);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setLookingUp(false);
    }
  }

  return (
    <div className="space-y-6 text-xs">
      <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
        <div className="font-bold text-sm">
          9. Truy cập hỗ trợ khẩn cấp (Break-glass) — Giới hạn cứng bảo vệ dữ liệu khách
        </div>
        <p>
          Bắt buộc nhập lý do (≥10 ký tự), phiên tự hết hạn tối đa 30 phút, mọi thao tác gắn cờ{" "}
          <code>break_glass: true</code> trong Audit Log và tự gửi email báo Admin của tổ chức. Chỉ tra cứu{" "}
          <strong>đơn lẻ đúng 1 mã vé hoặc 1 email</strong> — tuyệt đối không duyệt danh sách khách hàng loạt.
        </p>
      </div>

      {activeSession ? (
        <div className="bg-white rounded-2xl border-2 border-rose-500 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-rose-700 text-sm">
                Đang mở phiên Break-glass cho: {activeSession.tenantName}
              </div>
              <div className="text-slate-600">
                Lý do: <strong>{activeSession.reason}</strong> · Hết hạn:{" "}
                {formatVietnamTimestamp(activeSession.expiresAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleEnd(activeSession.id)}
              className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer"
            >
              Đóng phiên ngay
            </button>
          </div>

          <form onSubmit={handleSingleLookup} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200">
            <select
              value={lookupMode}
              onChange={(e) => setLookupMode(e.target.value as any)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
            >
              <option value="ticketCode">Tra cứu theo Mã vé chính xác</option>
              <option value="email">Tra cứu theo Email khách chính xác</option>
            </select>
            <input
              type="text"
              required
              value={lookupValue}
              onChange={(e) => setLookupValue(e.target.value)}
              placeholder={lookupMode === "ticketCode" ? "VD: EVT-123456" : "khach@congty.vn"}
              className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
            />
            <button
              type="submit"
              disabled={lookingUp}
              className="h-9 px-4 rounded-xl text-white font-bold cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              {lookingUp ? "Đang tìm…" : "Tra cứu đơn lẻ"}
            </button>
          </form>

          {lookupResult && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              {!lookupResult.registration ? (
                <p className="text-slate-600 font-medium">Không tìm thấy hồ sơ khớp chính xác trong tổ chức này.</p>
              ) : (
                <>
                  <div className="font-bold text-slate-900">
                    {lookupResult.registration.fullName} · Mã vé:{" "}
                    <code>{lookupResult.registration.ticketCode || "Chưa cấp"}</code> · Trạng thái:{" "}
                    {lookupResult.registration.status}
                  </div>
                  <div className="text-slate-600">
                    Sự kiện: {lookupResult.registration.eventName} · Email: {lookupResult.registration.email}
                  </div>
                  <div className="font-semibold text-slate-800 pt-1">Lịch sử gửi email gần nhất:</div>
                  {(lookupResult.emailLogs || []).length === 0 ? (
                    <div className="text-slate-500">Chưa có log email cho hồ sơ này.</div>
                  ) : (
                    lookupResult.emailLogs.map((el: any) => (
                      <div key={el.id} className="text-[11px] bg-white p-2 rounded border border-slate-200">
                        {el.type} · <strong>{el.status}</strong> ({el.sentBy || "SYSTEM"}) ·{" "}
                        {el.errorMessage ? (
                          <span className="text-rose-700">{el.errorMessage}</span>
                        ) : (
                          "OK"
                        )}
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleStart}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">Mở phiên hỗ trợ khẩn cấp mới</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tổ chức cần hỗ trợ *</label>
              <select
                required
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Chọn tổ chức --</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Thời lượng tối đa (5–30 phút)</label>
              <input
                type="number"
                min={5}
                max={30}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Math.min(30, Math.max(5, Number(e.target.value))))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lý do bắt buộc (≥10 ký tự) *</label>
              <input
                type="text"
                required
                minLength={10}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="VD: Khách tổ chức X báo lỗi không nhận được email vé..."
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={starting}
            className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
          >
            {starting ? "Đang mở phiên…" : "Mở phiên Break-glass & gửi email báo tenant"}
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
              <th className="py-2.5 px-3">Tổ chức / Super Admin</th>
              <th className="py-2.5 px-3">Lý do</th>
              <th className="py-2.5 px-3">Bắt đầu / Hết hạn</th>
              <th className="py-2.5 px-3">Email đã báo</th>
              <th className="py-2.5 px-3">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sessions.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 px-3">
                  <div className="font-bold text-slate-900">{s.tenantName}</div>
                  <div className="text-[11px] text-slate-500">{s.superAdminEmail}</div>
                </td>
                <td className="py-2.5 px-3">{s.reason}</td>
                <td className="py-2.5 px-3 text-[11px] text-slate-600">
                  {formatVietnamTimestamp(s.startedAt)} → {formatVietnamTimestamp(s.expiresAt)}
                </td>
                <td className="py-2.5 px-3 text-[11px] text-slate-500">
                  {(s.notifiedEmails || []).join(", ") || "Không có email nhận"}
                </td>
                <td className="py-2.5 px-3 font-bold">
                  {s.isActive ? (
                    <span className="text-rose-700">ĐANG MỞ</span>
                  ) : (
                    <span className="text-slate-500">Đã đóng</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
