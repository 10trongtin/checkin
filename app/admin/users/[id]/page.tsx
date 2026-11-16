"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

interface UserDetailPayload {
  user: {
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
    createdByName: string | null;
    createdAt: string;
    assignments: Array<{
      eventId: string;
      eventName: string;
      eventSlug: string;
      assignmentRole: string;
    }>;
  };
  activeSessionsCount: number;
  activityLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    detail: Record<string, any> | null;
    ip: string | null;
    createdAt: string;
  }>;
}

export default function AdminUserDetailPage() {
  const params = useParams();
  const userId = params.id as string;

  const [detail, setDetail] = useState<UserDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không tải được chi tiết thành viên");
      }
      setDetail(json);
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function runPostAction(endpoint: string, actionName: string, successFallback: string) {
    setBusyAction(actionName);
    setNotice(null);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Thao tác thất bại");
      }
      const msg =
        json.inviteStatus?.message ||
        json.resetStatus?.message ||
        successFallback;
      setNotice({
        ok:
          json.inviteStatus?.sent !== false &&
          json.resetStatus?.sent !== false,
        message: msg,
      });
      await loadDetail();
    } catch (err: any) {
      setNotice({ ok: false, message: err.message || "Thao tác thất bại" });
    } finally {
      setBusyAction(null);
    }
  }

  async function toggleActive(nextActive: boolean) {
    setBusyAction("toggle");
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể thay đổi trạng thái tài khoản");
      }
      setNotice({
        ok: true,
        message: nextActive
          ? "Đã mở khoá tài khoản."
          : "Đã khoá tài khoản và thu hồi mọi phiên đăng nhập hiện có.",
      });
      await loadDetail();
    } catch (err: any) {
      setNotice({ ok: false, message: err.message || "Thao tác thất bại" });
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
        Đang tải chi tiết thành viên…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 space-y-4">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error || "Không tìm thấy người dùng."}
        </div>
        <Link href="/admin/users" className="text-xs font-semibold text-blue-900 underline">
          ← Quay lại danh sách thành viên
        </Link>
      </div>
    );
  }

  const { user, activeSessionsCount, activityLogs } = detail;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link href="/admin/users" className="text-xs font-semibold text-blue-900 hover:underline">
            ← Danh sách thành viên
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">{user.name}</h1>
          <p className="text-sm text-slate-500">
            {user.email} {user.phone ? `• ${user.phone}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.inviteState !== "ACCEPTED" ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runPostAction(
                  `/api/admin/users/${user.id}/resend-invite`,
                  "resend",
                  "Đã gửi lại email mời đặt mật khẩu."
                )
              }
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "#0A2969" }}
            >
              {busyAction === "resend" ? "Đang gửi…" : "Gửi lại email mời (48h)"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runPostAction(
                  `/api/admin/users/${user.id}/reset-password`,
                  "reset",
                  "Đã gửi link đặt lại mật khẩu cho người dùng."
                )
              }
              className="px-3.5 py-2 rounded-xl text-xs font-bold border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
            >
              {busyAction === "reset" ? "Đang gửi…" : "Gửi link đặt lại mật khẩu"}
            </button>
          )}

          {user.lockedUntilAt && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runPostAction(
                  `/api/admin/users/${user.id}/unlock`,
                  "unlock",
                  "Đã mở khoá tạm tài khoản."
                )
              }
              className="px-3.5 py-2 rounded-xl text-xs font-bold border border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100 cursor-pointer disabled:opacity-50"
            >
              {busyAction === "unlock" ? "Đang mở…" : "Mở khoá tạm"}
            </button>
          )}

          {user.inviteState === "ACCEPTED" && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => toggleActive(!user.isActive)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                user.isActive
                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              {user.isActive ? "Khoá tài khoản" : "Mở khoá tài khoản"}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.ok ? "status" : "alert"}
          className={`p-4 rounded-xl border text-sm font-medium ${
            notice.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* Summary Cards (§11.1, §11.2 — shows activeSessionsCount without remote logout control) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Vai trò &amp; Trạng thái</div>
          <div className="text-sm font-bold text-slate-900">{user.role}</div>
          <div className="text-xs text-slate-600">
            Lời mời: <span className="font-semibold">{user.inviteState}</span> •{" "}
            {user.isActive ? "Đang mở" : "Đã khoá"}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Phiên đang hoạt động</div>
          <div className="text-2xl font-black text-slate-900">{activeSessionsCount}</div>
          <div className="text-[11px] text-slate-500">
            Chỉ chính chủ hoặc thao tác khoá mới thu hồi phiên.
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Đăng nhập &amp; Mật khẩu</div>
          <div className="text-xs text-slate-700">
            Đăng nhập cuối: {user.lastLoginAt ? formatVietnamTimestamp(user.lastLoginAt) : "Chưa có"}
          </div>
          <div className="text-xs text-slate-700">
            Đổi MK cuối:{" "}
            {user.passwordChangedAt ? formatVietnamTimestamp(user.passwordChangedAt) : "Chưa đổi"}
          </div>
          {user.mustChangePassword && (
            <div className="text-[11px] font-semibold text-amber-700">
              Đang yêu cầu đổi mật khẩu khi đăng nhập
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Sự kiện phụ trách</div>
          {user.role === "ADMIN" ? (
            <div className="text-xs text-slate-700 font-medium">Toàn bộ sự kiện của tổ chức</div>
          ) : user.assignments.length === 0 ? (
            <div className="text-xs text-amber-700">Chưa gán sự kiện</div>
          ) : (
            <div className="flex flex-wrap gap-1 pt-1">
              {user.assignments.map((a) => (
                <Link
                  key={a.eventId}
                  href={`/admin/events/${a.eventId}/dashboard`}
                  className="px-2 py-0.5 rounded bg-slate-100 text-xs font-medium text-blue-900 hover:underline"
                >
                  {a.eventName}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Activity Audit Timeline (§11.1) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Nhật ký hoạt động của thành viên</h2>
            <p className="text-xs text-slate-500">
              Hiển thị tối đa 100 hành động gần nhất do tài khoản này thực hiện trong tổ chức.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">{activityLogs.length} bản ghi</span>
        </div>

        {activityLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Thành viên này chưa có hoạt động nào được ghi nhận.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-3 px-5">Thời gian</th>
                  <th className="py-3 px-4">Hành động</th>
                  <th className="py-3 px-4">Đối tượng</th>
                  <th className="py-3 px-4">IP</th>
                  <th className="py-3 px-5">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activityLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-5 whitespace-nowrap text-slate-600">
                      {formatVietnamTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{log.action}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {log.entityType}
                      {log.entityId ? ` (${log.entityId.slice(0, 8)}…)` : ""}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{log.ip || "—"}</td>
                    <td className="py-3 px-5 text-slate-600 max-w-md truncate">
                      {log.detail ? JSON.stringify(log.detail) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
