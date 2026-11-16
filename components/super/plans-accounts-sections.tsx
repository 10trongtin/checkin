"use client";

import React, { useCallback, useEffect, useState } from "react";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

export function PlansSection({
  onFeedback,
}: {
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newPlan, setNewPlan] = useState({
    key: "",
    name: "",
    description: "",
    maxOpenEvents: "10",
    maxRegistrationsPerEvent: "5000",
    maxCustomDomainsPerEvent: "2",
    maxUsers: "20",
  });
  const [editingPlan, setEditingPlan] = useState<any | null>(null);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/super/plans");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải danh mục gói");
      setPlans(json.plans || []);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/super/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: newPlan.key,
          name: newPlan.name,
          description: newPlan.description || null,
          maxOpenEvents: newPlan.maxOpenEvents === "" ? null : Number(newPlan.maxOpenEvents),
          maxRegistrationsPerEvent:
            newPlan.maxRegistrationsPerEvent === "" ? null : Number(newPlan.maxRegistrationsPerEvent),
          maxCustomDomainsPerEvent:
            newPlan.maxCustomDomainsPerEvent === "" ? null : Number(newPlan.maxCustomDomainsPerEvent),
          maxUsers: newPlan.maxUsers === "" ? null : Number(newPlan.maxUsers),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể tạo gói");
      setNewPlan({
        key: "",
        name: "",
        description: "",
        maxOpenEvents: "10",
        maxRegistrationsPerEvent: "5000",
        maxCustomDomainsPerEvent: "2",
        maxUsers: "20",
      });
      onFeedback({ type: "ok", message: `Đã tạo gói ${json.plan.key}.` });
      await loadPlans();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlan) return;
    try {
      const res = await fetch(`/api/super/plans/${encodeURIComponent(editingPlan.key)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editingPlan.name,
          description: editingPlan.description,
          maxOpenEvents: editingPlan.maxOpenEvents === "" ? null : Number(editingPlan.maxOpenEvents),
          maxRegistrationsPerEvent:
            editingPlan.maxRegistrationsPerEvent === ""
              ? null
              : Number(editingPlan.maxRegistrationsPerEvent),
          maxCustomDomainsPerEvent:
            editingPlan.maxCustomDomainsPerEvent === ""
              ? null
              : Number(editingPlan.maxCustomDomainsPerEvent),
          maxUsers: editingPlan.maxUsers === "" ? null : Number(editingPlan.maxUsers),
          isActive: editingPlan.isActive,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi cập nhật gói");
      setEditingPlan(null);
      onFeedback({ type: "ok", message: `Đã cập nhật gói ${json.plan.key}.` });
      await loadPlans();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleToggleActive(plan: any) {
    try {
      const res = await fetch(`/api/super/plans/${encodeURIComponent(plan.key)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !plan.isActive }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể đổi trạng thái gói");
      onFeedback({
        type: "ok",
        message: json.plan.isActive
          ? `Đã mở lại gói ${json.plan.key} cho tổ chức mới.`
          : `Đã ngừng cung cấp gói ${json.plan.key} cho tổ chức mới (tổ chức cũ vẫn giữ nguyên).`,
      });
      await loadPlans();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  return (
    <div className="space-y-6">
      <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
        <strong>Phase 1 (Không thu tiền online):</strong> Gói dịch vụ định nghĩa 4 hạn mức kỹ thuật mặc định
        (Sự kiện OPEN, Đăng ký/sự kiện, Domain riêng/sự kiện, Tài khoản nội bộ). Để trống = không giới hạn (∞).
      </div>

      <form
        onSubmit={handleCreatePlan}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs"
      >
        <h3 className="text-sm font-bold text-slate-900">Tạo gói mới</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Mã gói (IN HOA) *</label>
            <input
              type="text"
              required
              placeholder="ENTERPRISE"
              value={newPlan.key}
              onChange={(e) => setNewPlan({ ...newPlan, key: e.target.value.toUpperCase() })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tên gói *</label>
            <input
              type="text"
              required
              placeholder="Doanh nghiệp (Enterprise)"
              value={newPlan.name}
              onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Mô tả gói</label>
            <input
              type="text"
              value={newPlan.description}
              onChange={(e) => setNewPlan({ ...newPlan, description: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max SK OPEN</label>
            <input
              type="number"
              min={0}
              placeholder="Trống = ∞"
              value={newPlan.maxOpenEvents}
              onChange={(e) => setNewPlan({ ...newPlan, maxOpenEvents: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Đăng ký / SK</label>
            <input
              type="number"
              min={0}
              placeholder="Trống = ∞"
              value={newPlan.maxRegistrationsPerEvent}
              onChange={(e) => setNewPlan({ ...newPlan, maxRegistrationsPerEvent: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Domain / SK</label>
            <input
              type="number"
              min={0}
              placeholder="Trống = ∞"
              value={newPlan.maxCustomDomainsPerEvent}
              onChange={(e) => setNewPlan({ ...newPlan, maxCustomDomainsPerEvent: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Users nội bộ</label>
            <input
              type="number"
              min={0}
              placeholder="Trống = ∞"
              value={newPlan.maxUsers}
              onChange={(e) => setNewPlan({ ...newPlan, maxUsers: e.target.value })}
              className="w-full h-9 px-3 rounded-lg border border-slate-300"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer"
          style={{ backgroundColor: "#0A2969" }}
        >
          + Thêm gói vào danh mục
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Đang tải danh mục gói…</div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-3 px-4">Mã / Tên gói</th>
                <th className="py-3 px-4">4 Hạn mức mặc định</th>
                <th className="py-3 px-4">Đang dùng</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plans.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900">
                      <code>{p.key}</code> — {p.name}
                    </div>
                    {p.description && <div className="text-[11px] text-slate-500">{p.description}</div>}
                  </td>
                  <td className="py-3 px-4 text-[11px] text-slate-700">
                    SK OPEN: <strong>{p.maxOpenEvents ?? "∞"}</strong> · ĐK/SK:{" "}
                    <strong>{p.maxRegistrationsPerEvent ?? "∞"}</strong> · Domain:{" "}
                    <strong>{p.maxCustomDomainsPerEvent ?? "∞"}</strong> · Users:{" "}
                    <strong>{p.maxUsers ?? "∞"}</strong>
                  </td>
                  <td className="py-3 px-4 font-bold">{p.tenantCount} tổ chức</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        p.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {p.isActive ? "Đang cung cấp" : "Ngừng cấp mới"}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPlan({
                          ...p,
                          maxOpenEvents: p.maxOpenEvents ?? "",
                          maxRegistrationsPerEvent: p.maxRegistrationsPerEvent ?? "",
                          maxCustomDomainsPerEvent: p.maxCustomDomainsPerEvent ?? "",
                          maxUsers: p.maxUsers ?? "",
                        })
                      }
                      className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Sửa hạn mức
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(p)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      {p.isActive ? "Ngừng cung cấp" : "Mở lại"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePlan}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl text-xs"
          >
            <h3 className="text-base font-bold text-slate-900">Chỉnh sửa gói {editingPlan.key}</h3>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tên gói</label>
              <input
                type="text"
                required
                value={editingPlan.name}
                onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mô tả</label>
              <input
                type="text"
                value={editingPlan.description || ""}
                onChange={(e) => setEditingPlan({ ...editingPlan, description: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max SK OPEN</label>
                <input
                  type="number"
                  min={0}
                  placeholder="Trống = ∞"
                  value={editingPlan.maxOpenEvents}
                  onChange={(e) => setEditingPlan({ ...editingPlan, maxOpenEvents: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Đăng ký / SK</label>
                <input
                  type="number"
                  min={0}
                  placeholder="Trống = ∞"
                  value={editingPlan.maxRegistrationsPerEvent}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, maxRegistrationsPerEvent: e.target.value })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Domain / SK</label>
                <input
                  type="number"
                  min={0}
                  placeholder="Trống = ∞"
                  value={editingPlan.maxCustomDomainsPerEvent}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, maxCustomDomainsPerEvent: e.target.value })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Users nội bộ</label>
                <input
                  type="number"
                  min={0}
                  placeholder="Trống = ∞"
                  value={editingPlan.maxUsers}
                  onChange={(e) => setEditingPlan({ ...editingPlan, maxUsers: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer"
                style={{ backgroundColor: "#0A2969" }}
              >
                Lưu gói
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function GlobalAccountsSection({
  onFeedback,
}: {
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailModal, setDetailModal] = useState<any | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (search.trim()) qs.set("search", search.trim());
      if (roleFilter) qs.set("role", roleFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const res = await fetch(`/api/super/users?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải danh sách tài khoản");
      setUsers(json.users || []);
      setTotal(json.total ?? 0);
      setTotalPages(json.totalPages ?? 1);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter, onFeedback]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleAction(userId: string, action: string) {
    try {
      const res = await fetch(`/api/super/users/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Thao tác thất bại");
      onFeedback({
        type: "ok",
        message:
          json.result?.inviteStatus?.message ||
          json.result?.resetStatus?.message ||
          "Đã thực hiện thao tác tài khoản.",
      });
      await loadUsers();
      if (detailModal?.user?.id === userId) {
        await openDetail(userId);
      }
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function openDetail(userId: string) {
    try {
      const res = await fetch(`/api/super/users/${userId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không tải được chi tiết tài khoản");
      setDetailModal(json);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-2xl border border-slate-200 text-xs">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm họ tên, email, SĐT, tổ chức toàn hệ thống…"
          className="flex-1 h-9 px-3 rounded-lg border border-slate-300"
        />
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
        >
          <option value="">Tất cả vai trò</option>
          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          <option value="ADMIN">ADMIN</option>
          <option value="EVENT_MANAGER">EVENT_MANAGER</option>
          <option value="RECEPTIONIST">RECEPTIONIST</option>
          <option value="VIEWER">VIEWER</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
        >
          <option value="">Mọi trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="LOCKED">Bị khoá</option>
          <option value="TEMP_LOCKED">Khoá tạm brute-force</option>
          <option value="PENDING_INVITE">Chưa đặt mật khẩu</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Đang tải {total} tài khoản…</div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-3 px-4">Người dùng</th>
                <th className="py-3 px-4">Tổ chức / Vai trò</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4">Đăng nhập cuối</th>
                <th className="py-3 px-4 text-right">Thao tác (không xem/đặt MK)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => openDetail(u.id)}
                      className="font-bold text-blue-900 hover:underline cursor-pointer text-left"
                    >
                      {u.name}
                    </button>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-800">{u.tenantName || "Nền tảng (System)"}</div>
                    <div className="text-[11px] text-slate-500">{u.role}</div>
                  </td>
                  <td className="py-3 px-4 space-y-1">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        u.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {u.isActive ? "Hoạt động" : "Đã khoá"}
                    </span>
                    {u.isTempLocked && (
                      <div className="text-[11px] font-bold text-amber-700">Khoá tạm 15p</div>
                    )}
                    {u.effectiveInviteState !== "ACCEPTED" && (
                      <div className="text-[11px] text-slate-500">Invite: {u.effectiveInviteState}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[11px] text-slate-600">
                    {u.lastLoginAt ? formatVietnamTimestamp(u.lastLoginAt) : "Chưa đăng nhập"}
                  </td>
                  <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDetail(u.id)}
                      className="px-2 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Chi tiết
                    </button>
                    {u.effectiveInviteState !== "ACCEPTED" ? (
                      <button
                        type="button"
                        onClick={() => handleAction(u.id, "resend-invite")}
                        className="px-2 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        Gửi lại mời
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAction(u.id, "reset-password")}
                        className="px-2 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        Link đặt MK
                      </button>
                    )}
                    {u.isTempLocked && (
                      <button
                        type="button"
                        onClick={() => handleAction(u.id, "unlock")}
                        className="px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
                      >
                        Mở khoá tạm
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAction(u.id, "revoke-sessions")}
                      className="px-2 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Thu hồi phiên
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAction(u.id, u.isActive ? "lock" : "activate")}
                      className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
                        u.isActive
                          ? "border border-rose-200 text-rose-700 hover:bg-rose-50"
                          : "border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {u.isActive ? "Khoá" : "Mở"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {totalPages > 1 && (
          <div className="p-3 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Trang {page}/{totalPages} ({total} tài khoản)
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

      {detailModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[88vh] overflow-y-auto text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">{detailModal.user.name}</h3>
                <p className="text-slate-500">
                  {detailModal.user.email} · {detailModal.user.role} ·{" "}
                  {detailModal.user.tenantName || "Nền tảng (System)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="px-3 py-1 rounded-lg border border-slate-200 font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Phiên đang hoạt động: {detailModal.user.activeSessionsCount}</span>
              <button
                type="button"
                onClick={() => handleAction(detailModal.user.id, "revoke-sessions")}
                className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
              >
                Thu hồi toàn bộ phiên
              </button>
            </div>

            <div>
              <h4 className="font-bold text-slate-800 mb-2">Phiên đăng nhập gần đây</h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {(detailModal.sessions || []).map((s: any) => (
                  <div
                    key={s.id}
                    className="p-2 rounded-lg border border-slate-200 flex items-center justify-between text-[11px]"
                  >
                    <span className="truncate">
                      IP: {s.ip || "—"} · {s.userAgent?.slice(0, 60) || "Trình duyệt"}
                    </span>
                    <span className={s.revokedAt ? "text-rose-600" : "text-emerald-700 font-bold"}>
                      {s.revokedAt ? `Đã thu hồi (${s.revokeReason || ""})` : "Đang mở"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-bold text-slate-800 mb-2">Nhật ký hoạt động của tài khoản</h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {(detailModal.activityLogs || []).map((a: any) => (
                  <div key={a.id} className="p-2 rounded-lg border border-slate-200 text-[11px]">
                    <div className="flex justify-between font-bold text-slate-800">
                      <code>{a.action}</code>
                      <span className="text-slate-500">{formatVietnamTimestamp(a.createdAt)}</span>
                    </div>
                    <div className="text-slate-500 truncate">{JSON.stringify(a.detail || {})}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
