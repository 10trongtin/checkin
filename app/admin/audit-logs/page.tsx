"use client";

import React, { useState, useEffect } from "react";

interface AuditLogEntry {
  id: string;
  tenantId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  detail: Record<string, any>;
  ip: string | null;
  createdAt: string;
}

const ACTION_MAP: Record<string, { label: string; badgeClass: string }> = {
  "user.create": { label: "Tạo tài khoản", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  "user.update": { label: "Cập nhật tài khoản", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  "user.delete": { label: "Xoá tài khoản", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  "event.create": { label: "Tạo sự kiện", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  "event.clone": { label: "Nhân bản sự kiện", badgeClass: "bg-purple-50 text-purple-700 border-purple-200" },
  "event.update": { label: "Cập nhật sự kiện", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  "registration.approve": { label: "Duyệt đăng ký", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  "registration.reject": { label: "Từ chối đăng ký", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  "registration.delete": { label: "Xoá đăng ký", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  "email_settings.update": { label: "Sửa cấu hình email", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  "email.test.send": { label: "Gửi email kiểm tra", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  "walkin.override_capacity": { label: "Vượt sức chứa tại quầy", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
};

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterAction, setFilterAction] = useState<string>("");
  const [filterEntityType, setFilterEntityType] = useState<string>("");

  useEffect(() => {
    loadLogs();
  }, [filterAction, filterEntityType]);

  async function loadLogs() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterAction) params.set("action", filterAction);
      if (filterEntityType) params.set("entityType", filterEntityType);

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setLogs(json.auditLogs || []);
      }
    } catch (e) {
      console.error("Failed to load audit logs:", e);
    } finally {
      setLoading(false);
    }
  }

  function formatTime(isoString: string) {
    try {
      const date = new Date(isoString);
      return date.toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return isoString;
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Nhật ký hoạt động (Audit Logs)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Ghi nhận mọi thao tác quản trị quan trọng, thay đổi phân quyền và dữ liệu trong tổ chức.
          </p>
        </div>

        <button
          type="button"
          aria-label="Làm mới danh sách nhật ký"
          onClick={loadLogs}
          className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
        >
          <svg className="w-4 h-4 mr-1.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Làm mới
        </button>
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs flex flex-wrap gap-4 items-center">
        <div>
          <label htmlFor="audit-filter-entity" className="block text-xs font-semibold text-slate-600 mb-1">Loại đối tượng</label>
          <select
            id="audit-filter-entity"
            value={filterEntityType}
            onChange={(e) => setFilterEntityType(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Tất cả đối tượng</option>
            <option value="user">Người dùng (user)</option>
            <option value="event">Sự kiện (event)</option>
            <option value="registration">Đăng ký (registration)</option>
            <option value="email_settings">Cấu hình email</option>
          </select>
        </div>

        <div>
          <label htmlFor="audit-filter-action" className="block text-xs font-semibold text-slate-600 mb-1">Hành động</label>
          <select
            id="audit-filter-action"
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Tất cả hành động</option>
            <option value="user.create">Tạo tài khoản</option>
            <option value="user.update">Cập nhật tài khoản</option>
            <option value="user.delete">Xoá tài khoản</option>
            <option value="event.create">Tạo sự kiện</option>
            <option value="event.clone">Nhân bản sự kiện</option>
            <option value="event.update">Cập nhật sự kiện</option>
            <option value="registration.delete">Xoá đăng ký</option>
          </select>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">Đang tải nhật ký...</div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-slate-500">Chưa có nhật ký hoạt động nào phù hợp.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-6">Thời gian</th>
                  <th className="py-3.5 px-4">Người thực hiện</th>
                  <th className="py-3.5 px-4">Hành động</th>
                  <th className="py-3.5 px-4">Đối tượng</th>
                  <th className="py-3.5 px-6">Chi tiết</th>
                  <th className="py-3.5 px-4">Địa chỉ IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-xs">
                {logs.map((log) => {
                  const actConfig = ACTION_MAP[log.action] || {
                    label: log.action,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/60 transition-colors font-sans">
                      <td className="py-3.5 px-6 text-slate-500 whitespace-nowrap text-xs font-mono">
                        {formatTime(log.createdAt)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 text-xs">
                          {log.actorName || "Hệ thống"}
                        </div>
                        <div className="text-[11px] text-slate-400">{log.actorEmail || "system"}</div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${actConfig.badgeClass}`}
                        >
                          {actConfig.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        <span className="font-semibold">{log.entityType}</span>
                        {log.entityId && (
                          <span className="text-[10px] text-slate-400 block font-mono">
                            {log.entityId.slice(0, 8)}...
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-6 text-xs text-slate-700 max-w-lg font-mono text-[11px]">
                        <pre className="whitespace-pre-wrap break-words">{JSON.stringify(log.detail)}</pre>
                      </td>

                      <td className="py-3.5 px-4 text-slate-500 font-mono text-xs whitespace-nowrap">
                        {log.ip || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
