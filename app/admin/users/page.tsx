"use client";

import React, { useState, useEffect } from "react";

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
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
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
  SUPER_ADMIN: {
    label: "Quản trị viên cấp cao",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    desc: "Quản trị hệ thống toàn bộ tổ chức",
  },
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    role: "EVENT_MANAGER",
    isActive: true,
    eventIds: [] as string[],
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, eventsRes] = await Promise.all([
        fetch("/api/admin/users"),
        fetch("/api/admin/events"),
      ]);

      if (!usersRes.ok) {
        throw new Error("Không thể tải danh sách tài khoản thành viên");
      }

      const usersJson = await usersRes.json();
      setUsers(usersJson.users || []);

      if (eventsRes.ok) {
        const eventsJson = await eventsRes.json();
        setEvents(eventsJson.events || []);
      }
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }

  function openCreateModal() {
    setEditingUser(null);
    setFormData({
      name: "",
      email: "",
      role: "EVENT_MANAGER",
      isActive: true,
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

    try {
      if (editingUser) {
        // Update user
        const res = await fetch(`/api/admin/users/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: formData.name,
            role: formData.role,
            isActive: formData.isActive,
            eventIds: formData.eventIds,
          }),
        });

        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Không thể cập nhật người dùng");
        }
      } else {
        // Create user
        const res = await fetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });

        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Không thể tạo tài khoản người dùng");
        }
      }

      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || "Đã xảy ra lỗi");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteUser(user: UserItem) {
    if (!confirm(`Bạn có chắc chắn muốn xoá tài khoản "${user.name}" (${user.email})?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Không thể xoá tài khoản");
        return;
      }
      await loadData();
    } catch (err: any) {
      alert(err.message || "Lỗi khi xoá tài khoản");
    }
  }

  function toggleEventSelection(eventId: string) {
    setFormData((prev) => {
      const exists = prev.eventIds.includes(eventId);
      if (exists) {
        return { ...prev, eventIds: prev.eventIds.filter((id) => id !== eventId) };
      } else {
        return { ...prev, eventIds: [...prev.eventIds, eventId] };
      }
    });
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Quản lý thành viên & Phân quyền
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý danh sách tài khoản nội bộ và phân quyền phụ trách sự kiện trong tổ chức (§11).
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
          Thêm thành viên
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">Đang tải danh sách thành viên...</div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            Chưa có thành viên nào khác trong tổ chức.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-6">Thành viên</th>
                  <th className="py-3.5 px-4">Vai trò</th>
                  <th className="py-3.5 px-4">Sự kiện phân công</th>
                  <th className="py-3.5 px-4">Trạng thái</th>
                  <th className="py-3.5 px-6 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => {
                  const roleConfig = ROLE_LABELS[user.role] || {
                    label: user.role,
                    badgeClass: "bg-slate-100 text-slate-700",
                    desc: "",
                  };

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-4 px-6">
                        <div className="font-semibold text-slate-900">{user.name}</div>
                        <div className="text-xs text-slate-500">{user.email}</div>
                      </td>

                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${roleConfig.badgeClass}`}
                        >
                          {roleConfig.label}
                        </span>
                      </td>

                      <td className="py-4 px-4">
                        {user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? (
                          <span className="text-xs text-slate-500 font-medium italic">
                            Toàn quyền mọi sự kiện
                          </span>
                        ) : user.assignments.length === 0 ? (
                          <span className="text-xs text-slate-400">Chưa phân công</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 max-w-xs">
                            {user.assignments.map((a) => (
                              <span
                                key={a.eventId}
                                className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 truncate max-w-[150px]"
                                title={a.eventName}
                              >
                                {a.eventName}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        {user.isActive ? (
                          <span className="inline-flex items-center text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            Hoạt động
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-300">
                            Tạm khoá
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(user)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                        >
                          Chỉnh sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(user)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
                        >
                          Xoá
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Add / Edit User */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingUser ? "Chỉnh sửa tài khoản thành viên" : "Thêm thành viên mới"}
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

              <div>
                <label htmlFor="user-modal-email" className="block text-xs font-semibold text-slate-700 mb-1">
                  Địa chỉ Email <span className="text-rose-500">*</span>
                </label>
                <input
                  id="user-modal-email"
                  type="email"
                  required
                  disabled={Boolean(editingUser)}
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="nguyenvana@picity.vn"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
                />
                {editingUser && (
                  <p className="text-[11px] text-slate-400 mt-1">Email không thể thay đổi sau khi tạo.</p>
                )}
              </div>

              <div>
                <label htmlFor="user-modal-role" className="block text-xs font-semibold text-slate-700 mb-1">
                  Vai trò phân quyền (§11) <span className="text-rose-500">*</span>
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
                  <p className="text-[11px] text-slate-400 mt-1">
                    Thành viên này sẽ chỉ được truy cập vào các sự kiện đã chọn.
                  </p>
                </div>
              )}

              {editingUser && (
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
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-semibold text-white transition-opacity shadow-sm hover:opacity-95 disabled:opacity-50"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {submitting ? "Đang lưu…" : editingUser ? "Lưu thay đổi" : "Tạo tài khoản"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
