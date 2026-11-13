"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface DashboardStats {
  registered: number;
  checkedIn: number;
  notArrived: number;
  attendanceRatePct: number | null;
  checkedInPeople: number;
  pendingApprovals: number;
  rejected: number;
  byAgency: Array<{
    agencyId: string;
    agencyName: string;
    registered: number;
    checkedIn: number;
    attendanceRatePct: number | null;
  }>;
  byAttendeeType: Array<{
    id: string;
    code: string;
    name: string;
    colorHex: string;
    quota: number | null;
    registered: number;
    checkedIn: number;
  }>;
  byTimeSlot: Array<{
    id: string;
    label: string;
    capacity: number | null;
    registered: number;
    checkedIn: number;
  }>;
  emailStats: {
    total: number;
    sent: number;
    failed: number;
    bounced: number;
  };
  updatedAt: string;
}

interface EventData {
  id: string;
  name: string;
  slug: string;
  location: string;
  startsAt: string;
  endsAt: string;
  status: string;
  lcdConfig?: {
    token?: string;
    welcomeDurationSeconds?: number;
    standbyMessage?: string;
  };
}

export default function EventDashboardPage() {
  const params = useParams();
  const eventId = params.id as string;

  const [event, setEvent] = useState<EventData | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function fetchData() {
    try {
      setError(null);
      const [evRes, statsRes] = await Promise.all([
        fetch(`/api/admin/events/${eventId}`),
        fetch(`/api/admin/events/${eventId}/stats`),
      ]);

      const evData = await evRes.json();
      const statsData = await statsRes.json();

      if (!evRes.ok) throw new Error(evData.error?.message || "Lỗi tải thông tin sự kiện");
      if (!statsRes.ok) throw new Error(statsData.error?.message || "Lỗi tải số liệu thống kê");

      setEvent(evData.event);
      setStats(statsData);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
    // Auto-refresh every 30 seconds (§10.4)
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [eventId]);

  if (loading && !stats) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
        Đang tải bảng điều khiển sự kiện...
      </div>
    );
  }

  if (error || !stats || !event) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 text-center text-xs">
        {error || "Không tìm thấy dữ liệu"}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Event Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between pb-6 border-b border-slate-200 gap-4">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                event.status === "OPEN"
                  ? "bg-emerald-100 text-emerald-800"
                  : event.status === "DRAFT"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {event.status === "OPEN"
                ? "Đang mở"
                : event.status === "DRAFT"
                ? "Bản nháp"
                : "Đã đóng"}
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs text-slate-500">📍 {event.location}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{event.name}</h1>
        </div>

        {/* Quick Operational Links */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/events/${eventId}/registrations`}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs hover:bg-slate-50"
          >
            📋 Danh sách đăng ký
          </Link>
          <Link
            href={`/checkin/${eventId}`}
            target="_blank"
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs hover:bg-slate-50"
          >
            📱 Màn hình Quét QR
          </Link>
          <Link
            href={
              event.lcdConfig?.token
                ? `/lcd/${eventId}?token=${encodeURIComponent(event.lcdConfig.token)}`
                : `/lcd/${eventId}`
            }
            target="_blank"
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs"
            style={{ backgroundColor: "#0A2969" }}
          >
            🖥️ Màn hình chào LCD
          </Link>
          {stats.pendingApprovals > 0 && (
            <Link
              href={`/admin/events/${eventId}/approvals`}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-500 text-white shadow-xs hover:bg-amber-600"
            >
              ⏳ Duyệt ({stats.pendingApprovals})
            </Link>
          )}
          <Link
            href={`/admin/events/${eventId}/domains`}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            🌐 Tên miền riêng
          </Link>
          <Link
            href={`/admin/events/${eventId}/embed`}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            🧩 Nhúng form
          </Link>
          <Link
            href={`/admin/events/${eventId}/wizard`}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            ⚙️ Cấu hình
          </Link>
        </div>
      </div>

      {/* TOP SECTION: 3 BIG NUMBERS (§18.10) & 1 INSTANT EXCEL EXPORT BUTTON */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Number 1: Đã đăng ký */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center flex flex-col justify-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Đã đăng ký
          </span>
          <div className="text-5xl font-black text-slate-900 mt-2 tracking-tight">
            {stats.registered}
          </div>
          <span className="text-[11px] text-slate-400 mt-1">khách hợp lệ</span>
        </div>

        {/* Number 2: Đã đến */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center flex flex-col justify-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Đã đến
          </span>
          <div
            className="text-5xl font-black mt-2 tracking-tight"
            style={{ color: "#00D2D3" }}
          >
            {stats.checkedIn}
          </div>
          <span className="text-[11px] text-slate-400 mt-1">
            {stats.checkedInPeople > stats.checkedIn
              ? `(Tổng ${stats.checkedInPeople} người tính cả người đi cùng)`
              : "đã check-in tại quầy"}
          </span>
        </div>

        {/* Number 3: Chưa đến */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center flex flex-col justify-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Chưa đến
          </span>
          <div className="text-5xl font-black text-amber-500 mt-2 tracking-tight">
            {stats.notArrived}
          </div>
          <span className="text-[11px] text-slate-400 mt-1">chưa quét vé</span>
        </div>

        {/* 1 Instant Excel Export Button (§18.10, §10.4) */}
        <div className="bg-blue-900 rounded-2xl p-6 text-white shadow-xs flex flex-col justify-between text-center md:text-left">
          <div>
            <div className="text-xs font-bold tracking-wider uppercase opacity-80">
              Báo cáo sự kiện
            </div>
            <div className="text-xl font-bold mt-1">Tải dữ liệu đầy đủ</div>
            <p className="text-[11px] opacity-80 mt-1 leading-relaxed">
              Xuất tệp Excel gồm 2 trang tính: Danh sách đăng ký và Báo cáo theo Sàn.
            </p>
          </div>
          <div className="pt-4">
            <a
              href={`/api/admin/events/${eventId}/export.xlsx`}
              download
              className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-white text-blue-900 shadow-sm hover:bg-slate-100 transition-colors"
            >
              📥 Xuất Excel
            </a>
          </div>
        </div>
      </div>

      {/* SECOND SECTION: BÁO CÁO THEO SÀN (§10.4, §15) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Báo cáo theo Sàn phân phối</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Thống kê số lượng khách đăng ký và tỷ lệ tham dự thực tế của từng đơn vị (§10.4)
            </p>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={fetchData}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
            >
              🔄 Làm mới
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4">Sàn phân phối</th>
                <th className="py-3 px-4 text-center">Đã đăng ký</th>
                <th className="py-3 px-4 text-center">Đã đến</th>
                <th className="py-3 px-4 text-center">Tỉ lệ đến (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.byAgency.map((item) => (
                <tr key={item.agencyId} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-bold text-slate-900">{item.agencyName}</td>
                  <td className="py-3 px-4 text-center font-semibold text-slate-700">
                    {item.registered}
                  </td>
                  <td className="py-3 px-4 text-center font-semibold" style={{ color: "#00D2D3" }}>
                    {item.checkedIn}
                  </td>
                  <td className="py-3 px-4 text-center font-bold text-slate-800">
                    {item.attendanceRatePct !== null ? `${item.attendanceRatePct}%` : "—"}
                  </td>
                </tr>
              ))}

              {/* Dòng Tổng (§10.4, §15) */}
              <tr className="bg-slate-50 font-black text-slate-900 border-t-2 border-slate-200">
                <td className="py-3 px-4">Tổng cộng cả sự kiện</td>
                <td className="py-3 px-4 text-center">{stats.registered}</td>
                <td className="py-3 px-4 text-center" style={{ color: "#0A2969" }}>
                  {stats.checkedIn}
                </td>
                <td className="py-3 px-4 text-center">
                  {stats.attendanceRatePct !== null ? `${stats.attendanceRatePct}%` : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* THIRD SECTION: CHI TIẾT THEO LOẠI KHÁCH & KHUNG GIỜ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* By Attendee Type */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Phân loại người tham dự</h3>
          <div className="space-y-3">
            {stats.byAttendeeType.map((at) => (
              <div
                key={at.id}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 border border-slate-100"
              >
                <div className="flex items-center space-x-2.5">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: at.colorHex }}
                  ></span>
                  <span className="text-xs font-bold text-slate-800">{at.name}</span>
                </div>
                <div className="text-xs text-slate-600 space-x-3">
                  <span>
                    Đăng ký: <strong>{at.registered}</strong>
                  </span>
                  <span>
                    Đã đến:{" "}
                    <strong style={{ color: at.colorHex }}>{at.checkedIn}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* By Time Slots if any */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Khung giờ tham quan</h3>
          {stats.byTimeSlot.length === 0 ? (
            <div className="text-xs text-slate-400 p-4 text-center">
              Sự kiện không bật tính năng chia khung giờ
            </div>
          ) : (
            <div className="space-y-3">
              {stats.byTimeSlot.map((sl) => (
                <div
                  key={sl.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 border border-slate-100"
                >
                  <span className="text-xs font-bold text-slate-800">{sl.label}</span>
                  <div className="text-xs text-slate-600 space-x-3">
                    <span>
                      Đã đặt: <strong>{sl.registered}</strong>
                      {sl.capacity ? ` / ${sl.capacity}` : ""}
                    </span>
                    <span>
                      Đã vào: <strong>{sl.checkedIn}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
