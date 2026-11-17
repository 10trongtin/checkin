"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface PendingItem {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  agencyName: string | null;
  attendeeTypeName: string | null;
  timeSlotLabel: string | null;
  plannedGuestCount: number;
  createdAt: string;
}

export default function ApprovalsPage() {
  const params = useParams();
  const eventId = params.id as string;

  const [items, setItems] = useState<PendingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [confirmApproveTarget, setConfirmApproveTarget] = useState<PendingItem | null>(null);

  async function loadPending() {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}/approvals`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi nạp danh sách chờ duyệt");
      setItems(data.items || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPending();
  }, [eventId]);

  async function handleApprove(regId: string) {
    try {
      setActionLoadingId(regId);
      const res = await fetch(`/api/admin/registrations/${regId}/approve`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Duyệt không thành công");

      setItems((prev) => prev.filter((item) => item.id !== regId));
    } catch (err: any) {
      alert(`Lỗi duyệt: ${err.message}`);
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleReject(regId: string) {
    const reason = prompt("Nhập lý do từ chối (tuỳ chọn):");
    if (reason === null) return; // user cancelled prompt

    try {
      setActionLoadingId(regId);
      const res = await fetch(`/api/admin/registrations/${regId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Từ chối không thành công");

      setItems((prev) => prev.filter((item) => item.id !== regId));
    } catch (err: any) {
      alert(`Lỗi từ chối: ${err.message}`);
    } finally {
      setActionLoadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center space-x-3 text-xs text-slate-500 mb-1">
            <Link href={`/admin/events/${eventId}/dashboard`} className="hover:underline">
              ← Bảng điều khiển sự kiện
            </Link>
            <span>•</span>
            <Link href={`/admin/events/${eventId}/registrations`} className="hover:underline text-blue-900 font-semibold">
              Danh sách đăng ký →
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Hàng chờ duyệt đăng ký
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Xét duyệt danh sách đăng ký tham dự trước khi chính thức phát hành vé QR và thiệp mời
          </p>
        </div>

        <button
          type="button"
          onClick={loadPending}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 shadow-xs hover:bg-slate-50 cursor-pointer"
        >
          🔄 Làm mới
        </button>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
          Đang tải danh sách chờ duyệt...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 font-bold flex items-center justify-center mx-auto text-lg mb-3">
            ✓
          </div>
          <h3 className="text-sm font-bold text-slate-900">Không có hồ sơ nào đang chờ duyệt</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            Mọi hồ sơ đăng ký hợp lệ đã được phê duyệt hoặc chưa có lượt đăng ký mới nào.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4">Họ và tên</th>
                  <th className="py-3 px-4">Số điện thoại</th>
                  <th className="py-3 px-4">Sàn phân phối</th>
                  <th className="py-3 px-4">Loại khách</th>
                  <th className="py-3 px-4">Khung giờ</th>
                  <th className="py-3 px-4 text-center">Đi cùng</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 font-bold text-slate-900">{item.fullName}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">{item.phone}</td>
                    <td className="py-3.5 px-4 text-slate-600">{item.agencyName || "Khách tự do"}</td>
                    <td className="py-3.5 px-4 text-slate-600">{item.attendeeTypeName || "Khách"}</td>
                    <td className="py-3.5 px-4 text-slate-600">{item.timeSlotLabel || "—"}</td>
                    <td className="py-3.5 px-4 text-center text-slate-600">
                      {item.plannedGuestCount > 0 ? item.plannedGuestCount : "0"}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setConfirmApproveTarget(item)}
                        disabled={actionLoadingId === item.id}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white shadow-xs cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: "#0A2969" }}
                      >
                        {actionLoadingId === item.id ? "…" : "✓ Duyệt"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(item.id)}
                        disabled={actionLoadingId === item.id}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Dialog before Approving (BT-58) */}
      {confirmApproveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-approve-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200 text-xs">
            <h3 id="confirm-approve-title" className="text-base font-bold text-slate-900">
              Xác nhận duyệt đăng ký
            </h3>
            <p className="text-slate-600 leading-relaxed">
              Hệ thống sẽ cấp vé QR và gửi email thiệp mời cho khách sau đây. Vui lòng kiểm tra lại thông tin trước khi xác nhận:
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
              <div>
                <span className="text-slate-500">Họ và tên:</span>{" "}
                <strong className="text-slate-900">{confirmApproveTarget.fullName}</strong>
              </div>
              <div>
                <span className="text-slate-500">SĐT:</span>{" "}
                <span className="font-mono text-slate-800">{confirmApproveTarget.phone}</span>
              </div>
              <div>
                <span className="text-slate-500">Sàn phân phối:</span>{" "}
                <strong className="text-slate-800">{confirmApproveTarget.agencyName || "Khách tự do"}</strong>
              </div>
              <div>
                <span className="text-slate-500">Khung giờ:</span>{" "}
                <strong className="text-slate-800">{confirmApproveTarget.timeSlotLabel || "—"}</strong>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmApproveTarget(null)}
                disabled={actionLoadingId === confirmApproveTarget.id}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={actionLoadingId === confirmApproveTarget.id}
                onClick={async () => {
                  const targetId = confirmApproveTarget.id;
                  await handleApprove(targetId);
                  setConfirmApproveTarget(null);
                }}
                className="px-4 py-2 rounded-xl text-white font-bold shadow-xs cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "#0A2969" }}
              >
                {actionLoadingId === confirmApproveTarget.id
                  ? "Đang duyệt..."
                  : "Xác nhận duyệt & cấp vé"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
