"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatVietnamTimestamp, formatVietnamTime } from "@/lib/format/datetime";

interface DashboardStats {
  registered: number;
  registeredPeople?: number;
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
    registeredPeople?: number;
    checkedIn: number;
    checkedInPeople?: number;
    attendanceRatePct: number | null;
  }>;
  byAttendeeType: Array<{
    id: string;
    code: string;
    name: string;
    colorHex: string;
    quota: number | null;
    registered: number;
    registeredPeople?: number;
    checkedIn: number;
    checkedInPeople?: number;
  }>;
  byTimeSlot: Array<{
    id: string;
    label: string;
    capacity: number | null;
    registered: number;
    registeredPeople?: number;
    checkedIn: number;
    checkedInPeople?: number;
  }>;
  emailStats: {
    total: number;
    sent: number;
    failed: number;
    bounced: number;
  };
  recentCheckins?: Array<{
    id: string;
    ticketCode: string;
    fullName: string;
    phoneMasked: string;
    agencyName: string;
    attendeeTypeName: string;
    attendeeColor: string;
    checkedInAt: string | null;
    checkinMethod: string;
    checkedInPartySize: number;
  }>;
  checkinTimeline?: Array<{
    bucketKey: string;
    label: string;
    count: number;
    people: number;
  }>;
  integrationDeliveries?: {
    enabled: boolean;
    dataPushEnabled?: boolean;
    destinationUrl: string;
    total: number;
    sent: number;
    queued: number;
    failed: number;
    lastError: string | null;
    items: Array<{
      id: string;
      eventKind: string;
      status: string;
      attempts: number;
      lastError: string | null;
      sentAt: string | null;
      createdAt: string;
      registrationId: string | null;
      fullName: string | null;
      ticketCode: string | null;
    }>;
  };
  operationalReadiness?: {
    assignedReceptionistsCount: number;
    fallbackListDownloaded: boolean;
    landingUrl: string;
  };
  featureFlags?: {
    customDomainsEnabled?: boolean;
    embedFormEnabled?: boolean;
    integrationsEnabled?: boolean;
    walkInEnabled?: boolean;
    bulkRemindersEnabled?: boolean;
    customEmailServerEnabled?: boolean;
  };
  capacityUsage?: {
    effectiveCap: number | null;
    bookedPeople: number;
    pct: number | null;
    rejectedCount: number;
    lastRejectedAt: string | null;
  };
  poweredBy?: {
    visible: boolean;
    text: string;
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

function formatAttendanceRate(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return "—";
  return `${pct.toFixed(1)}%`;
}

export default function EventDashboardPage() {
  const params = useParams();
  const eventId = params.id as string;

  const [event, setEvent] = useState<EventData | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [userRole, setUserRole] = useState<string>("VIEWER");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendingEmailType, setSendingEmailType] = useState<"REMINDER" | "THANK_YOU" | null>(null);
  const [retryingDeliveryId, setRetryingDeliveryId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [manualSaleSent, setManualSaleSent] = useState(false);
  const [manualFallbackDone, setManualFallbackDone] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setManualSaleSent(window.localStorage.getItem(`picity_ops_sale_sent_${eventId}`) === "1");
    setManualFallbackDone(
      window.localStorage.getItem(`picity_ops_fallback_done_${eventId}`) === "1"
    );
  }, [eventId]);

  const fetchData = useCallback(async () => {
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
  }, [eventId]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user?.role) setUserRole(data.user.role);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchData();
    // Auto-refresh every 30 seconds (§10.4)
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  async function handleSendBulkEmail(type: "REMINDER" | "THANK_YOU") {
    const label = type === "REMINDER" ? "nhắc lịch (REMINDER)" : "cảm ơn (THANK_YOU)";
    if (!window.confirm(`Xác nhận xếp hàng gửi email ${label} cho khách đủ điều kiện?`)) {
      return;
    }
    try {
      setSendingEmailType(type);
      setActionNotice(null);
      const res = await fetch(`/api/admin/events/${eventId}/send-reminders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không gửi được email");
      setActionNotice({
        ok: true,
        message: `${data.message} (Bỏ qua chưa có email: ${data.skippedNoEmail || 0}${
          type === "THANK_YOU" ? `, chưa đồng ý MARKETING: ${data.skippedConsent || 0}` : ""
        }).`,
      });
      await fetchData();
    } catch (err: any) {
      setActionNotice({ ok: false, message: err.message || "Lỗi gửi email" });
    } finally {
      setSendingEmailType(null);
    }
  }

  async function handleRetryDelivery(deliveryId: string) {
    try {
      setRetryingDeliveryId(deliveryId);
      setActionNotice(null);
      const res = await fetch(`/api/admin/integration-deliveries/${deliveryId}/retry`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error?.message || "Thử lại webhook không thành công");
      }
      setActionNotice({ ok: true, message: data.message || "Đã gửi lại gói tin thành công" });
      await fetchData();
    } catch (err: any) {
      setActionNotice({ ok: false, message: err.message || "Lỗi thử lại webhook" });
    } finally {
      setRetryingDeliveryId(null);
    }
  }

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

  // Show operational readiness banner 1 day before event starts (§18.15)
  const startsMs = new Date(event.startsAt).getTime();
  const hoursUntilStart = (startsMs - Date.now()) / (3600 * 1000);
  const vnTomorrowDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(Date.now() + 24 * 3600 * 1000));
  const vnEventDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(event.startsAt));
  const showPreEventBanner =
    event.status !== "CLOSED" &&
    event.status !== "ARCHIVED" &&
    !Number.isNaN(startsMs) &&
    (vnEventDate === vnTomorrowDate || (hoursUntilStart > 0 && hoursUntilStart <= 36));

  const fallbackReady = Boolean(stats.operationalReadiness?.fallbackListDownloaded) || manualFallbackDone;
  const receptionReady = (stats.operationalReadiness?.assignedReceptionistsCount ?? 0) > 0;
  const saleLinkReady = stats.registered > 0 || manualSaleSent;
  const landingUrl =
    stats.operationalReadiness?.landingUrl ||
    (typeof window !== "undefined" ? `${window.location.origin}/e/${event.slug}` : `/e/${event.slug}`);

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
          <div className="text-[11px] text-slate-500 mt-1">
            Cập nhật gần nhất:{" "}
            <span className="font-semibold text-slate-700">
              {stats.updatedAt ? formatVietnamTimestamp(stats.updatedAt) : "—"}
            </span>
          </div>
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
            rel="noreferrer"
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs hover:bg-slate-50"
          >
            📱 Mở trang lễ tân
          </Link>
          <Link
            href={`/admin/events/${eventId}/wizard?step=4`}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 shadow-xs hover:bg-slate-50"
          >
            Màn hình chào LCD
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
            prefetch={false}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            ⚙️ Cấu hình
          </Link>
          <a
            href={`/api/admin/events/${eventId}/export.xlsx`}
            download
            className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 whitespace-nowrap"
            style={{ backgroundColor: "#0A2969" }}
          >
            📥 Xuất Excel đầy đủ
          </a>
        </div>
      </div>

      {/* §5.6 CAPACITY 80%/100% & LOST-OPPORTUNITY BANNER */}
      {stats.capacityUsage &&
        stats.capacityUsage.effectiveCap != null &&
        ((stats.capacityUsage.pct ?? 0) >= 80 || stats.capacityUsage.rejectedCount > 0) && (
          <div
            data-testid="event-capacity-upgrade-banner"
            role="status"
            className={`rounded-2xl border px-5 py-4 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              (stats.capacityUsage.pct ?? 0) >= 100 || stats.capacityUsage.rejectedCount > 0
                ? "bg-rose-50 border-rose-300 text-rose-950"
                : "bg-amber-50 border-amber-300 text-amber-950"
            }`}
          >
            <div className="space-y-1">
              <div className="font-bold">
                {(stats.capacityUsage.pct ?? 0) >= 100
                  ? `Sự kiện đã đạt 100% sức chứa (${stats.capacityUsage.bookedPeople}/${stats.capacityUsage.effectiveCap} khách)`
                  : `Sắp đạt giới hạn sức chứa: đã sử dụng ${stats.capacityUsage.pct}% (${stats.capacityUsage.bookedPeople}/${stats.capacityUsage.effectiveCap} khách)`}
              </div>
              {stats.capacityUsage.rejectedCount > 0 && (
                <p data-testid="event-rejected-opportunities" className="text-[11px] font-semibold">
                  Cơ hội đã mất: đã có{" "}
                  <strong>{stats.capacityUsage.rejectedCount} lượt đăng ký</strong> bị từ chối vì sự kiện
                  đủ chỗ.
                </p>
              )}
            </div>
            <Link
              href="/checkout"
              className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0"
              style={{ backgroundColor: "#0A2969" }}
            >
              Nâng cấp để nhận thêm khách →
            </Link>
          </div>
        )}

      {/* 1-DAY-BEFORE OPERATIONAL CHECKLIST BANNER (§18.15) */}
      {showPreEventBanner && (
        <div
          role="region"
          aria-label="Kiểm tra vận hành trước ngày sự kiện"
          className="bg-amber-50 border border-amber-300 rounded-2xl px-5 py-3.5 text-xs text-amber-950 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="font-bold shrink-0">Ngày mai sự kiện diễn ra — kiểm tra:</div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {/* 1. Đã tải danh sách dự phòng */}
            <div className="inline-flex items-center gap-1.5">
              {stats.operationalReadiness?.fallbackListDownloaded ? (
                <span className="font-semibold text-emerald-800">
                  ☑ đã tải danh sách dự phòng
                </span>
              ) : (
                <>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={fallbackReady}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setManualFallbackDone(checked);
                        if (typeof window !== "undefined") {
                          window.localStorage.setItem(
                            `picity_ops_fallback_done_${eventId}`,
                            checked ? "1" : "0"
                          );
                        }
                      }}
                    />
                    <span>đã tải danh sách dự phòng</span>
                  </label>
                  <a
                    href={`/api/admin/events/${eventId}/fallback-list?groupBy=agency&format=print`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => {
                      setTimeout(() => {
                        void fetchData();
                      }, 800);
                    }}
                    className="underline font-bold text-blue-900"
                  >
                    (Tải ngay)
                  </a>
                </>
              )}
            </div>

            {/* 2. Đã gán đủ lễ tân (trạng thái lấy từ hệ thống, không bắt tick tay) */}
            <div className="inline-flex items-center gap-1.5">
              {receptionReady ? (
                <span className="font-semibold text-emerald-800">
                  ☑ đã gán đủ lễ tân ({stats.operationalReadiness?.assignedReceptionistsCount})
                </span>
              ) : (
                <>
                  <span className="font-semibold text-amber-900">☐ chưa gán lễ tân</span>
                  <Link href="/admin/users" className="underline font-bold text-blue-900">
                    (Gán ngay)
                  </Link>
                </>
              )}
            </div>

            {/* 3. Link đăng ký đã gửi cho sale */}
            <div className="inline-flex items-center gap-1.5">
              {stats.registered > 0 ? (
                <span className="font-semibold text-emerald-800">
                  ☑ link đăng ký đã gửi cho sale
                </span>
              ) : (
                <>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={saleLinkReady}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setManualSaleSent(checked);
                        if (typeof window !== "undefined") {
                          window.localStorage.setItem(
                            `picity_ops_sale_sent_${eventId}`,
                            checked ? "1" : "0"
                          );
                        }
                      }}
                    />
                    <span>link đăng ký đã gửi cho sale</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(landingUrl);
                      setManualSaleSent(true);
                      if (typeof window !== "undefined") {
                        window.localStorage.setItem(`picity_ops_sale_sent_${eventId}`, "1");
                      }
                    }}
                    className="underline font-bold text-blue-900 cursor-pointer"
                  >
                    (Sao chép link)
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP SECTION: 3 BIG NUMBERS (§18.10, §10.4 — BT-45, BT-46) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Number 1: Đã đăng ký */}
        <Link
          href={`/admin/events/${eventId}/registrations?status=VALID`}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center flex flex-col justify-center hover:border-blue-400 transition-colors"
        >
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Đã đăng ký
          </span>
          <div className="text-5xl font-black text-slate-900 mt-2 tracking-tight">
            {stats.registered}
          </div>
          <span className="text-[11px] text-slate-500 mt-1">
            {stats.registered} lượt đăng ký ({stats.registeredPeople ?? stats.registered} người)
          </span>
        </Link>

        {/* Number 2: Đã đến */}
        <Link
          href={`/admin/events/${eventId}/registrations?status=CHECKED_IN`}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center flex flex-col justify-center hover:border-cyan-400 transition-colors"
        >
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Đã đến
          </span>
          <div
            className="text-5xl font-black mt-2 tracking-tight"
            style={{ color: "#00D2D3" }}
          >
            {stats.checkedIn}
          </div>
          <span className="text-[11px] text-slate-500 mt-1">
            Đã đến: {stats.checkedIn} lượt đăng ký ({stats.checkedInPeople} người)
          </span>
        </Link>

        {/* Number 3: Chưa đến */}
        <Link
          href={`/admin/events/${eventId}/registrations?status=REGISTERED`}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center flex flex-col justify-center hover:border-amber-400 transition-colors"
        >
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Chưa đến
          </span>
          <div className="text-5xl font-black text-amber-500 mt-2 tracking-tight">
            {stats.notArrived}
          </div>
          <span className="text-[11px] text-slate-400 mt-1">lượt chưa quét vé (bấm xem)</span>
        </Link>
      </div>

      {actionNotice && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            actionNotice.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {actionNotice.message}
        </div>
      )}

      {/* SECOND SECTION: BÁO CÁO THEO SÀN (§10.4, §15) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Báo cáo theo Sàn phân phối</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Thống kê số lượt / số người đăng ký và tỷ lệ tham dự thực tế của từng đơn vị
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/admin/events/${eventId}/fallback-list?groupBy=agency&format=xlsx`}
              download
              className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 whitespace-nowrap"
            >
              📋 Danh sách dự phòng khi mất mạng
            </a>
            <button
              type="button"
              onClick={fetchData}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer whitespace-nowrap"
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
                <th className="py-3 px-4 text-center">Đã đăng ký (lượt / người)</th>
                <th className="py-3 px-4 text-center">Đã đến (lượt / người)</th>
                <th className="py-3 px-4 text-center">Tỉ lệ đến (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stats.byAgency.map((item) => (
                <tr key={item.agencyId} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-bold text-slate-900">
                    <Link
                      href={`/admin/events/${eventId}/registrations?agencyId=${item.agencyId}&status=VALID`}
                      className="text-blue-900 hover:underline"
                    >
                      {item.agencyName}
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-center font-semibold text-slate-700">
                    <Link
                      href={`/admin/events/${eventId}/registrations?agencyId=${item.agencyId}&status=VALID`}
                      className="hover:underline"
                    >
                      {item.registered} lượt ({item.registeredPeople ?? item.registered} người)
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-center font-semibold" style={{ color: "#00D2D3" }}>
                    <Link
                      href={`/admin/events/${eventId}/registrations?agencyId=${item.agencyId}&status=CHECKED_IN`}
                      className="hover:underline"
                    >
                      {item.checkedIn} lượt ({item.checkedInPeople ?? item.checkedIn} người)
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-center font-bold text-slate-800">
                    {formatAttendanceRate(item.attendanceRatePct)}
                  </td>
                </tr>
              ))}

              {/* Dòng Tổng (§10.4, §15) */}
              <tr className="bg-slate-50 font-black text-slate-900 border-t-2 border-slate-200">
                <td className="py-3 px-4">Tổng cộng cả sự kiện</td>
                <td className="py-3 px-4 text-center">
                  {stats.registered} lượt ({stats.registeredPeople ?? stats.registered} người)
                </td>
                <td className="py-3 px-4 text-center" style={{ color: "#0A2969" }}>
                  {stats.checkedIn} lượt ({stats.checkedInPeople} người)
                </td>
                <td className="py-3 px-4 text-center">
                  {formatAttendanceRate(stats.attendanceRatePct)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* DETAIL KPI STRIP (§10.4, §25.6) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500">Tổng người đã đăng ký</div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {stats.registeredPeople ?? stats.registered}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            từ {stats.registered} lượt đăng ký hợp lệ
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500">Tổng người dự kiến đã đến</div>
          <div className="text-2xl font-black mt-1" style={{ color: "#0A2969" }}>
            {stats.checkedInPeople}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {stats.checkedIn} lượt vé đã check-in
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500">Tỉ lệ đến</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">
            {formatAttendanceRate(stats.attendanceRatePct)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">trên tổng số lượt đã đăng ký</div>
        </div>
        <Link
          href={`/admin/events/${eventId}/approvals`}
          className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-amber-400 transition-colors block"
        >
          <div className="text-[11px] font-bold text-slate-500">Chờ duyệt</div>
          <div className="text-2xl font-black text-amber-600 mt-1">{stats.pendingApprovals}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">hồ sơ chưa cấp vé (bấm duyệt)</div>
        </Link>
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
                    Đăng ký: <strong>{at.registered} lượt</strong> ({at.registeredPeople ?? at.registered} người)
                  </span>
                  <span>
                    Đã đến:{" "}
                    <strong style={{ color: at.colorHex }}>{at.checkedIn} lượt</strong> (
                    {at.checkedInPeople ?? at.checkedIn} người)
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
                      Đã đặt: <strong>{sl.registered} lượt</strong>
                      {sl.capacity ? ` / ${sl.capacity}` : ""} ({sl.registeredPeople ?? sl.registered} người)
                    </span>
                    <span>
                      Đã vào: <strong>{sl.checkedIn} lượt</strong> ({sl.checkedInPeople ?? sl.checkedIn} người)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* FOURTH SECTION (#12): BIỂU ĐỒ CHECK-IN & TỈ LỆ THEO SÀN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Biểu đồ Check-in theo khung giờ thực tế */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Biểu đồ lưu lượng check-in theo giờ</h3>
            <p className="text-[11px] text-slate-500">
              Số vé đã check-in theo từng khung giờ (giờ Việt Nam UTC+7)
            </p>
          </div>
          {!stats.checkinTimeline || stats.checkinTimeline.length === 0 ? (
            <div className="text-xs text-slate-400 p-6 text-center bg-slate-50 rounded-xl">
              Chưa có dữ liệu check-in thực tế để vẽ biểu đồ.
            </div>
          ) : (
            (() => {
              const maxCount = Math.max(...stats.checkinTimeline.map((t) => t.count), 1);
              return (
                <div className="space-y-2.5">
                  {stats.checkinTimeline.map((bucket) => {
                    const widthPct = Math.max(Math.round((bucket.count / maxCount) * 100), 4);
                    return (
                      <div key={bucket.bucketKey} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="font-semibold text-slate-700">{bucket.label}</span>
                          <span className="font-bold text-slate-900">
                            {bucket.count} vé ({bucket.people} người)
                          </span>
                        </div>
                        <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${widthPct}%`, backgroundColor: "#0A2969" }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </div>

        {/* Chart 2: Biểu đồ so sánh tỷ lệ đến theo Sàn */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Biểu đồ tỷ lệ tham dự theo Sàn</h3>
            <p className="text-[11px] text-slate-500">
              So sánh số khách đã check-in so với tổng đã đăng ký của từng đơn vị
            </p>
          </div>
          {stats.byAgency.length === 0 ? (
            <div className="text-xs text-slate-400 p-6 text-center bg-slate-50 rounded-xl">
              Chưa có Sàn phân phối.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.byAgency.slice(0, 10).map((ag) => {
                const pct = ag.attendanceRatePct ?? 0;
                return (
                  <div key={ag.agencyId} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-slate-800 truncate pr-2">
                        {ag.agencyName}
                      </span>
                      <span className="font-bold text-slate-700 shrink-0">
                        {ag.checkedIn}/{ag.registered} lượt ({ag.checkedInPeople ?? ag.checkedIn}/{ag.registeredPeople ?? ag.registered} người){" "}
                        <span style={{ color: "#0A2969" }}>
                          ({formatAttendanceRate(ag.attendanceRatePct)})
                        </span>
                      </span>
                    </div>
                    <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(pct, 100)}%`,
                          backgroundColor: "#00D2D3",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* FIFTH SECTION (#12 & #13): THỐNG KÊ EMAIL & GỬI NHẮC LỊCH / CẢM ƠN */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Thống kê Email & Gửi thông báo sự kiện
            </h3>
            <p className="text-[11px] text-slate-500">
              Theo dõi trạng thái email thiệp mời, nhắc lịch, cảm ơn và kích hoạt gửi hàng loạt.
            </p>
          </div>
          {(userRole === "ADMIN" || userRole === "EVENT_MANAGER") && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={
                  sendingEmailType !== null ||
                  stats.featureFlags?.bulkRemindersEnabled === false
                }
                title={
                  stats.featureFlags?.bulkRemindersEnabled === false
                    ? "Tính năng gửi nhắc lịch đang tắt bởi Quản trị nền tảng"
                    : undefined
                }
                onClick={() => handleSendBulkEmail("REMINDER")}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: "#0A2969" }}
              >
                {sendingEmailType === "REMINDER"
                  ? "Đang xếp hàng nhắc lịch..."
                  : stats.featureFlags?.bulkRemindersEnabled === false
                  ? "🔔 Nhắc lịch (Đang tắt bởi Quản trị)"
                  : "🔔 Gửi nhắc lịch (REMINDER)"}
              </button>
              <button
                type="button"
                disabled={sendingEmailType !== null}
                onClick={() => handleSendBulkEmail("THANK_YOU")}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
              >
                {sendingEmailType === "THANK_YOU"
                  ? "Đang xếp hàng cảm ơn..."
                  : "💌 Gửi cảm ơn (THANK_YOU)"}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] text-slate-500 font-semibold">Tổng log email</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{stats.emailStats.total}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
            <div className="text-[11px] text-emerald-700 font-semibold">Đã gửi (SENT)</div>
            <div className="text-2xl font-black text-emerald-800 mt-1">{stats.emailStats.sent}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-100">
            <div className="text-[11px] text-rose-700 font-semibold">Thất bại (FAILED)</div>
            <div className="text-2xl font-black text-rose-800 mt-1">{stats.emailStats.failed}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-100">
            <div className="text-[11px] text-amber-800 font-semibold">Bị trả lại (BOUNCED)</div>
            <div className="text-2xl font-black text-amber-900 mt-1">{stats.emailStats.bounced}</div>
          </div>
        </div>
      </div>

      {/* SIXTH SECTION (#12): DANH SÁCH CHECK-IN MỚI NHẤT */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Khách check-in mới nhất</h3>
            <p className="text-[11px] text-slate-500">
              15 lượt đón tiếp gần nhất tại quầy lễ tân
            </p>
          </div>
          <Link
            href={`/admin/events/${eventId}/registrations?status=CHECKED_IN`}
            className="text-xs font-bold text-blue-900 hover:underline"
          >
            Xem tất cả →
          </Link>
        </div>

        {!stats.recentCheckins || stats.recentCheckins.length === 0 ? (
          <div className="text-xs text-slate-400 p-6 text-center bg-slate-50 rounded-xl">
            Chưa có khách nào check-in.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Mã vé</th>
                  <th className="py-2.5 px-3">Họ và tên</th>
                  <th className="py-2.5 px-3">Sàn</th>
                  <th className="py-2.5 px-3">Loại khách</th>
                  <th className="py-2.5 px-3 text-center">Tổng người dự kiến đã đến</th>
                  <th className="py-2.5 px-3 text-center">Kênh</th>
                  <th className="py-2.5 px-3 text-right">Giờ check-in</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.recentCheckins.map((rc) => (
                  <tr key={rc.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{rc.ticketCode}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">
                      {rc.fullName}
                      <span className="block text-[10px] text-slate-400 font-normal">
                        {rc.phoneMasked}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{rc.agencyName}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: rc.attendeeColor || "#0A2969" }}
                      >
                        {rc.attendeeTypeName}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold">{rc.checkedInPartySize}</td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700">
                        {rc.checkinMethod}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-500">
                      {rc.checkedInAt ? formatVietnamTime(rc.checkedInAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SEVENTH SECTION (#12): TRẠNG THÁI ĐẨY DỮ LIỆU RA NGOÀI (integration_deliveries) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Trạng thái đẩy dữ liệu Webhook / Google Sheets (integration_deliveries)
            </h3>
            <p className="text-[11px] text-slate-500">
              {stats.integrationDeliveries?.dataPushEnabled === false ? (
                <span className="font-bold text-amber-800">
                  Tính năng đẩy dữ liệu đang tắt bởi Super Admin
                </span>
              ) : stats.integrationDeliveries?.enabled ? (
                `Đang bật đẩy ra: ${stats.integrationDeliveries.destinationUrl || "—"}`
              ) : (
                "Tích hợp Webhook đang tắt (có thể bật trong Bước 3 của Wizard)."
              )}
            </p>
          </div>
          {stats.integrationDeliveries && (
            <div className="flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">
                Đã gửi: {stats.integrationDeliveries.sent}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">
                Chờ gửi: {stats.integrationDeliveries.queued}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800">
                Lỗi: {stats.integrationDeliveries.failed}
              </span>
            </div>
          )}
        </div>

        {stats.integrationDeliveries?.lastError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-2.5 text-xs">
            <strong>Lỗi gần nhất:</strong> {stats.integrationDeliveries.lastError}
          </div>
        )}

        {!stats.integrationDeliveries || stats.integrationDeliveries.items.length === 0 ? (
          <div className="text-xs text-slate-400 p-5 text-center bg-slate-50 rounded-xl">
            Chưa có lượt đẩy dữ liệu tích hợp nào.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2 px-3">Loại sự kiện</th>
                  <th className="py-2 px-3">Khách / Mã vé</th>
                  <th className="py-2 px-3 text-center">Trạng thái</th>
                  <th className="py-2 px-3 text-center">Số lần thử</th>
                  <th className="py-2 px-3">Chi tiết</th>
                  <th className="py-2 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.integrationDeliveries.items.map((dlv) => (
                  <tr key={dlv.id}>
                    <td className="py-2 px-3 font-mono font-bold text-slate-800">
                      {dlv.eventKind}
                    </td>
                    <td className="py-2 px-3 text-slate-700">
                      {dlv.fullName ? `${dlv.fullName} (${dlv.ticketCode || "—"})` : "Gói kiểm thử"}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          dlv.status === "SENT"
                            ? "bg-emerald-100 text-emerald-800"
                            : dlv.status === "FAILED"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {dlv.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center">{dlv.attempts}</td>
                    <td className="py-2 px-3 text-[11px] text-slate-500 max-w-xs truncate">
                      {dlv.lastError ||
                        (dlv.sentAt ? `Gửi lúc ${formatVietnamTimestamp(dlv.sentAt)}` : "Đang chờ")}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {userRole === "ADMIN" &&
                        dlv.status === "FAILED" &&
                        stats.integrationDeliveries?.dataPushEnabled !== false && (
                        <button
                          type="button"
                          disabled={retryingDeliveryId === dlv.id}
                          onClick={() => handleRetryDelivery(dlv.id)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          {retryingDeliveryId === dlv.id ? "Đang gửi..." : "🔄 Thử lại"}
                        </button>
                      )}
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
