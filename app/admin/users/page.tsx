"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { formatVietnamTimestamp, formatVietnamTime } from "@/lib/format/datetime";

interface AssignedEvent {
  eventId: string;
  eventName: string;
  eventSlug: string;
  assignmentRole: string;
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  isActive: boolean;
  inviteState: "PENDING" | "ACCEPTED" | "EXPIRED" | "FAILED";
  inviteExpiresAt: string | null;
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
  failedLoginCount: number;
  lockedUntilAt: string | null;
  lastLoginAt: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  assignments: AssignedEvent[];
}

interface EventOption {
  id: string;
  name: string;
  slug: string;
}

const ROLE_LABELS: Record<string, { label: string; badgeClass: string; desc: string }> = {
  ADMIN: {
    label: "Quản trị viên",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    desc: "Toàn quyền quản lý trong tổ chức",
  },
  EVENT_MANAGER: {
    label: "Quản lý sự kiện (BTC)",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    desc: "Tạo và quản lý các sự kiện được phân công",
  },
  RECEPTIONIST: {
    label: "Lễ tân",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    desc: "Quét vé, check-in và đón tiếp khách tại quầy",
  },
  VIEWER: {
    label: "Xem báo cáo",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    desc: "Chỉ xem bảng điều khiển và xuất số liệu",
  },
};

type StatusFilterKey =
  | "ALL"
  | "ACTIVE"
  | "PENDING"
  | "EXPIRED"
  | "FAILED"
  | "DISABLED"
  | "LOCKED_TEMP";

function getStatusBadge(u: UserItem): { key: StatusFilterKey; label: string; className: string } {
  if (u.lockedUntilAt && new Date(u.lockedUntilAt).getTime() > Date.now()) {
    return {
      key: "LOCKED_TEMP",
      label: `Khoá tạm đến ${formatVietnamTime(u.lockedUntilAt)}`,
      className: "bg-orange-50 text-orange-800 border-orange-200",
    };
  }
  if (u.inviteState === "FAILED") {
    return {
      key: "FAILED",
      label: "Gửi mời lỗi",
      className: "bg-rose-50 text-rose-800 border-rose-200",
    };
  }
  if (u.inviteState === "EXPIRED") {
    return {
      key: "EXPIRED",
      label: "Hết hạn lời mời",
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (u.inviteState === "PENDING") {
    return {
      key: "PENDING",
      label: "Chưa đặt mật khẩu",
      className: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }
  if (!u.isActive) {
    return {
      key: "DISABLED",
      label: "Đã khoá",
      className: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  return {
    key: "ACTIVE",
    label: "Đang hoạt động",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<{ ok: boolean; message: string } | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>("ALL");

  // Modal Create/Edit State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    role: "EVENT_MANAGER",
    isActive: true,
    eventIds: [] as string[],
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Confirm Action Dialog State (replaces native confirm/alert)
  const [confirmAction, setConfirmAction] = useState<{
    user: UserItem;
    kind: "LOCK" | "UNLOCK_ACCOUNT" | "UNLOCK_TEMP" | "RESEND_INVITE" | "RESET_PASSWORD";
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, eventsRes, meRes] = await Promise.all([
        fetch("/api/admin/users"),
        fetch("/api/admin/events"),
        fetch("/api/auth/me"),
      ]);

      const usersJson = await usersRes.json();
      if (!usersRes.ok) {
        throw new Error(usersJson.error || "Không thể tải danh sách tài khoản thành viên");
      }
      setUsers(usersJson.users || []);

      if (eventsRes.ok) {
        const eventsJson = await eventsRes.json();
        setEvents(eventsJson.events || []);
      }
      if (meRes.ok) {
        const meJson = await meRes.json();
        setCurrentUserId(meJson?.user?.userId || null);
      }
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      const badge = getStatusBadge(u);
      if (statusFilter !== "ALL" && badge.key !== statusFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.phone && u.phone.toLowerCase().includes(q))
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  function openCreateModal() {
    setEditingUser(null);
    setFormData({
      name: "",
      email: "",
      phone: "",
      role: "EVENT_MANAGER",
      isActive: false,
      eventIds: [],
    });
    setFormError(null);
    setIsModalOpen(true);
  }

  function openEditModal(user: UserItem) {
    setEditingUser(user);
    setFormData({
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      role: user.role,
      isActive: user.isActive,
      eventIds: user.assignments.map((a) => a.eventId),
    });
    setFormError(null);
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setBannerNotice(null);

    try {
      if (editingUser) {
        const res = await fetch(`/api/admin/users/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: formData.name,
            phone: formData.phone,
            email: formData.email,
            role: formData.role,
            isActive: editingUser.inviteState === "ACCEPTED" ? formData.isActive : undefined,
            eventIds: formData.eventIds,
          }),
        });

        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || json.error || "Không thể cập nhật người dùng");
        }

        const verification = json.user?.emailChangeVerification;
        if (verification?.requested) {
          setBannerNotice({
            ok: verification.sent,
            message: verification.sent
              ? `Đã lưu thông tin và gửi email xác minh đổi địa chỉ sang ${verification.targetEmail}.`
              : `Đã lưu thông tin nhưng chưa gửi được email xác minh tới ${verification.targetEmail}: ${verification.message}`,
          });
        } else {
          setBannerNotice({ ok: true, message: `Đã cập nhật thành viên ${formData.name}.` });
        }
      } else {
        const res = await fetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: formData.name,
            email: formData.email,
            phone: formData.phone,
            role: formData.role,
            eventIds: formData.eventIds,
          }),
        });

        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || json.error || "Không thể tạo tài khoản người dùng");
        }

        const invite = json.inviteStatus;
        setBannerNotice({
          ok: Boolean(invite?.sent),
          message: invite?.sent
            ? `Đã tạo thành viên ${formData.name} và gửi email mời đặt mật khẩu (hiệu lực 48 giờ).`
            : `Đã tạo dòng tài khoản nhưng CHƯA gửi được email mời (${invite?.message || "lỗi cấu hình email hệ thống"}). Vui lòng bấm "Gửi lại lời mời" sau khi kiểm tra cấu hình.`,
        });
      }

      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || "Đã xảy ra lỗi");
    } finally {
      setSubmitting(false);
    }
  }

  async function executeConfirmAction() {
    if (!confirmAction) return;
    setActionBusy(true);
    setBannerNotice(null);

    const { user, kind } = confirmAction;
    try {
      if (kind === "LOCK" || kind === "UNLOCK_ACCOUNT") {
        const res = await fetch(`/api/admin/users/${user.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: kind === "UNLOCK_ACCOUNT" }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || json.error || "Không thể thay đổi trạng thái tài khoản");
        }
        setBannerNotice({
          ok: true,
          message:
            kind === "LOCK"
              ? `Đã khoá tài khoản ${user.name} và thu hồi mọi phiên đăng nhập hiện có.`
              : `Đã mở khoá tài khoản ${user.name}.`,
        });
      } else if (kind === "UNLOCK_TEMP") {
        const res = await fetch(`/api/admin/users/${user.id}/unlock`, { method: "POST" });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Không thể mở khoá tạm");
        }
        setBannerNotice({ ok: true, message: `Đã mở khoá tạm cho ${user.name}.` });
      } else if (kind === "RESEND_INVITE") {
        const res = await fetch(`/api/admin/users/${user.id}/resend-invite`, { method: "POST" });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Không thể gửi lại lời mời");
        }
        setBannerNotice({
          ok: Boolean(json.inviteStatus?.sent),
          message:
            json.inviteStatus?.message ||
            "Đã xử lý gửi lại lời mời đặt mật khẩu.",
        });
      } else if (kind === "RESET_PASSWORD") {
        const res = await fetch(`/api/admin/users/${user.id}/reset-password`, { method: "POST" });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Không thể gửi link đặt lại mật khẩu");
        }
        setBannerNotice({
          ok: Boolean(json.resetStatus?.sent),
          message: json.resetStatus?.sent
            ? `Đã gửi liên kết đặt lại mật khẩu (1 giờ) cho ${user.email} và yêu cầu đổi mật khẩu khi đăng nhập lại.`
            : `Đã đặt cờ yêu cầu đổi mật khẩu nhưng gửi email thất bại: ${json.resetStatus?.message || "lỗi email hệ thống"}.`,
        });
      }

      setConfirmAction(null);
      await loadData();
    } catch (err: any) {
      setBannerNotice({ ok: false, message: err.message || "Thao tác thất bại" });
      setConfirmAction(null);
    } finally {
      setActionBusy(false);
    }
  }

  function toggleEventSelection(eventId: string) {
    setFormData((prev) => {
      const exists = prev.eventIds.includes(eventId);
      if (exists) {
        return { ...prev, eventIds: prev.eventIds.filter((id) => id !== eventId) };
      }
      return { ...prev, eventIds: [...prev.eventIds, eventId] };
    });
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Quản lý thành viên &amp; Phân quyền
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Mời thành viên mới qua email (tự đặt mật khẩu trong 48 giờ), theo dõi trạng thái kích hoạt và gán sự kiện phụ trách.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl font-semibold text-white shadow-sm transition-opacity hover:opacity-95 cursor-pointer"
          style={{ backgroundColor: "#0A2969" }}
        >
          <svg className="w-5 h-5 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Mời thành viên
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {bannerNotice && (
        <div
          role={bannerNotice.ok ? "status" : "alert"}
          className={`p-4 rounded-xl border text-sm font-medium ${
            bannerNotice.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {bannerNotice.message}
        </div>
      )}

      {/* Search & Filters (§11.1) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo họ tên, email hoặc SĐT…"
          className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
        />
        <select
          aria-label="Lọc theo vai trò"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
        >
          <option value="ALL">Tất cả vai trò</option>
          <option value="ADMIN">Quản trị viên</option>
          <option value="EVENT_MANAGER">Quản lý sự kiện (BTC)</option>
          <option value="RECEPTIONIST">Lễ tân</option>
          <option value="VIEWER">Xem báo cáo</option>
        </select>
        <select
          aria-label="Lọc theo trạng thái"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilterKey)}
          className="h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="PENDING">Chưa đặt mật khẩu</option>
          <option value="EXPIRED">Hết hạn lời mời</option>
          <option value="FAILED">Gửi mời lỗi</option>
          <option value="LOCKED_TEMP">Đang khoá tạm</option>
          <option value="DISABLED">Đã khoá</option>
        </select>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">Đang tải danh sách thành viên…</div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            Không có thành viên nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-5">Thành viên</th>
                  <th className="py-3.5 px-4">Vai trò</th>
                  <th className="py-3.5 px-4">Sự kiện phụ trách</th>
                  <th className="py-3.5 px-4">Trạng thái</th>
                  <th className="py-3.5 px-4">Đăng nhập cuối / Người tạo</th>
                  <th className="py-3.5 px-5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const roleInfo = ROLE_LABELS[u.role] || {
                    label: u.role,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                    desc: "",
                  };
                  const statusBadge = getStatusBadge(u);
                  const isSelf = currentUserId === u.id;
                  const isTempLocked = Boolean(
                    u.lockedUntilAt && new Date(u.lockedUntilAt).getTime() > Date.now()
                  );

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-4 px-5">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="font-semibold text-blue-900 hover:underline block"
                        >
                          {u.name}
                          {isSelf && (
                            <span className="ml-1.5 text-[11px] font-medium text-slate-500">
                              (Bạn)
                            </span>
                          )}
                        </Link>
                        <div className="text-xs text-slate-500">{u.email}</div>
                        {u.phone && <div className="text-xs text-slate-500">SĐT: {u.phone}</div>}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${roleInfo.badgeClass}`}
                        >
                          {roleInfo.label}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        {u.role === "ADMIN" ? (
                          <span className="text-xs text-slate-500 italic">Toàn bộ sự kiện</span>
                        ) : u.assignments.length === 0 ? (
                          <span className="text-xs text-amber-600 font-medium">Chưa gán sự kiện</span>
                        ) : (
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {u.assignments.map((a) => (
                              <span
                                key={a.eventId}
                                className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
                              >
                                {a.eventName}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-500 space-y-0.5">
                        <div>
                          Đăng nhập:{" "}
                          {u.lastLoginAt ? formatVietnamTimestamp(u.lastLoginAt) : "Chưa có"}
                        </div>
                        {u.createdByName && <div>Tạo bởi: {u.createdByName}</div>}
                      </td>
                      <td className="py-4 px-5 text-right space-x-1.5 whitespace-nowrap">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="inline-flex px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 transition-colors"
                        >
                          Chi tiết
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                        >
                          Sửa
                        </button>
                        {u.inviteState !== "ACCEPTED" ? (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ user: u, kind: "RESEND_INVITE" })}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 transition-colors cursor-pointer"
                          >
                            Gửi lại mời
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ user: u, kind: "RESET_PASSWORD" })}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-800 bg-indigo-50 hover:bg-indigo-100 transition-colors cursor-pointer"
                          >
                            Đặt lại MK
                          </button>
                        )}
                        {isTempLocked && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ user: u, kind: "UNLOCK_TEMP" })}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-orange-800 bg-orange-50 hover:bg-orange-100 transition-colors cursor-pointer"
                          >
                            Mở khoá tạm
                          </button>
                        )}
                        {u.inviteState === "ACCEPTED" && !isSelf && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                user: u,
                                kind: u.isActive ? "LOCK" : "UNLOCK_ACCOUNT",
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              u.isActive
                                ? "text-rose-700 bg-rose-50 hover:bg-rose-100"
                                : "text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                            }`}
                          >
                            {u.isActive ? "Khoá" : "Mở khoá"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingUser ? "Chỉnh sửa tài khoản thành viên" : "Mời thành viên mới"}
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {!editingUser && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs leading-relaxed">
                Hệ thống sẽ gửi email chứa liên kết kích hoạt (hiệu lực 48 giờ) để thành viên tự đặt mật khẩu. Quản trị viên không đặt mật khẩu thay người dùng.
              </div>
            )}

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="user-modal-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  id="user-modal-name"
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ví dụ: Nguyễn Văn A"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="user-modal-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Địa chỉ Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="user-modal-email"
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="nguyenvana@picity.vn"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {editingUser && formData.email.trim().toLowerCase() !== editingUser.email && (
                    <p className="text-[11px] text-amber-700 mt-1">
                      Đổi email sẽ gửi thư xác minh tới email mới; email cũ vẫn dùng được tới khi xác minh xong.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="user-modal-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    id="user-modal-phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="0901234567"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="user-modal-role" className="block text-xs font-semibold text-slate-700 mb-1">
                  Vai trò phân quyền <span className="text-rose-500">*</span>
                </label>
                <select
                  id="user-modal-role"
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="ADMIN">Quản trị viên (Toàn quyền)</option>
                  <option value="EVENT_MANAGER">Quản lý sự kiện (BTC)</option>
                  <option value="RECEPTIONIST">Lễ tân (Quét mã, check-in)</option>
                  <option value="VIEWER">Xem báo cáo (Chỉ xem dữ liệu)</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {ROLE_LABELS[formData.role]?.desc}
                </p>
              </div>

              {formData.role !== "ADMIN" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phân công sự kiện phụ trách
                  </label>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1.5 bg-slate-50/50">
                    {events.length === 0 ? (
                      <p className="text-xs text-slate-400 p-2">Chưa có sự kiện nào trong hệ thống</p>
                    ) : (
                      events.map((ev) => (
                        <label
                          key={ev.id}
                          className="flex items-center space-x-2.5 p-1.5 hover:bg-white rounded-lg cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={formData.eventIds.includes(ev.id)}
                            onChange={() => toggleEventSelection(ev.id)}
                            className="rounded text-blue-600 focus:ring-blue-500"
                          />
                          <span className="font-medium text-slate-800">{ev.name}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}

              {editingUser && editingUser.inviteState === "ACCEPTED" && currentUserId !== editingUser.id && (
                <div className="pt-2">
                  <label className="flex items-center space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.isActive}
                      onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs font-semibold text-slate-800">
                      Cho phép tài khoản này đăng nhập và hoạt động
                    </span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-semibold text-white transition-opacity shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {submitting ? "Đang xử lý…" : editingUser ? "Lưu thay đổi" : "Tạo & gửi email mời"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Xác nhận thao tác</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmAction.kind === "LOCK" &&
                `Khoá tài khoản "${confirmAction.user.name}" (${confirmAction.user.email})? Mọi phiên đăng nhập hiện tại của tài khoản này sẽ bị thu hồi ngay.`}
              {confirmAction.kind === "UNLOCK_ACCOUNT" &&
                `Mở khoá cho tài khoản "${confirmAction.user.name}" (${confirmAction.user.email})?`}
              {confirmAction.kind === "UNLOCK_TEMP" &&
                `Mở khoá tạm sớm cho tài khoản "${confirmAction.user.name}" do nhập sai mật khẩu?`}
              {confirmAction.kind === "RESEND_INVITE" &&
                `Gửi lại email mời đặt mật khẩu mới (48 giờ) cho "${confirmAction.user.email}"? Liên kết mời cũ sẽ bị vô hiệu ngay.`}
              {confirmAction.kind === "RESET_PASSWORD" &&
                `Gửi liên kết đặt lại mật khẩu (1 giờ) tới "${confirmAction.user.email}" và bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp?`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={executeConfirmAction}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "#0A2969" }}
              >
                {actionBusy ? "Đang thực hiện…" : "Xác nhận"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
