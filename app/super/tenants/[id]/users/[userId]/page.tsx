"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

export default function SuperTenantUserDetailPage() {
  const params = useParams();
  const tenantId = params.id as string;
  const userId = params.userId as string;

  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}/users/${userId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không tải được chi tiết tài khoản");
      setDetail(json);
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }, [tenantId, userId]);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(action: "resend-invite" | "reset-password" | "unlock" | "lock" | "activate") {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}/users/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Thao tác thất bại");
      setNotice({
        ok: json.result?.sent !== false,
        message: json.result?.message || "Đã thực hiện thao tác.",
      });
      await load();
    } catch (err: any) {
      setNotice({ ok: false, message: err.message || "Lỗi thao tác" });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Đang tải thông tin…</div>;
  }
  if (error || !detail) {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error || "Không tìm thấy người dùng"}
        </div>
        <Link href={`/super/tenants/${tenantId}`} className="text-xs font-semibold text-blue-900 underline">
          ← Quay lại chi tiết tổ chức
        </Link>
      </div>
    );
  }

  const { user, activeSessionsCount, activityLogs } = detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link href={`/super/tenants/${tenantId}`} className="text-xs font-semibold text-blue-900 hover:underline">
            ← Chi tiết tổ chức
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">{user.name}</h1>
          <p className="text-xs text-slate-500">
            {user.email} {user.phone ? `• ${user.phone}` : ""} • Vai trò: {user.role}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {user.inviteState !== "ACCEPTED" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction("resend-invite")}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              Gửi lại lời mời (48h)
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction("reset-password")}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-50 border border-indigo-200 text-indigo-800 cursor-pointer"
            >
              Gửi link đặt lại MK
            </button>
          )}
          {user.lockedUntilAt && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction("unlock")}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-orange-50 border border-orange-200 text-orange-800 cursor-pointer"
            >
              Mở khoá tạm
            </button>
          )}
          {user.inviteState === "ACCEPTED" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(user.isActive ? "lock" : "activate")}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 border border-slate-200 text-slate-800 cursor-pointer"
            >
              {user.isActive ? "Khoá tài khoản" : "Mở khoá tài khoản"}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            notice.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {notice.message}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-1">
          <div className="text-slate-500 font-semibold">Trạng thái</div>
          <div className="text-sm font-bold text-slate-900">
            {user.inviteState} • {user.isActive ? "Đang hoạt động" : "Đang khoá"}
          </div>
          {user.lockedUntilAt && (
            <div className="text-orange-700">
              Khoá tạm đến {formatVietnamTimestamp(user.lockedUntilAt)}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-1">
          <div className="text-slate-500 font-semibold">Phiên đăng nhập đang mở</div>
          <div className="text-2xl font-black text-slate-900">{activeSessionsCount}</div>
          <div className="text-[11px] text-slate-500">
            Super Admin không đăng xuất hộ từng phiên; chỉ khoá tài khoản mới thu hồi toàn bộ.
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs space-y-1">
          <div className="text-slate-500 font-semibold">Mốc thời gian</div>
          <div>
            Đăng nhập cuối: {user.lastLoginAt ? formatVietnamTimestamp(user.lastLoginAt) : "Chưa có"}
          </div>
          <div>
            Đổi MK cuối:{" "}
            {user.passwordChangedAt ? formatVietnamTimestamp(user.passwordChangedAt) : "Chưa đổi"}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Nhật ký hoạt động ({activityLogs.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-3 px-5">Thời gian</th>
                <th className="py-3 px-4">Hành động</th>
                <th className="py-3 px-4">Đối tượng</th>
                <th className="py-3 px-5">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activityLogs.map((log: any) => (
                <tr key={log.id}>
                  <td className="py-3 px-5 whitespace-nowrap text-slate-600">
                    {formatVietnamTimestamp(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{log.action}</td>
                  <td className="py-3 px-4 text-slate-600">{log.entityType}</td>
                  <td className="py-3 px-5 text-slate-600 max-w-md truncate">
                    {JSON.stringify(log.detail || {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
