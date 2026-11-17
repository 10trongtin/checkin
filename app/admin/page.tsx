"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { TenantAdminOverview } from "@/lib/admin/overview";
import { formatVietnamCompactDateTime } from "@/lib/format/datetime";

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Nháp",
  OPEN: "Đang mở đăng ký",
  CLOSED: "Đã đóng đăng ký",
  CANCELLED: "Đã huỷ",
  ARCHIVED: "Lưu trữ",
};

/**
 * Tenant Admin Overview Dashboard (§10.9, §18.10, §18.17):
 * - 3 số lớn: Đã đăng ký / Đã đến / Chưa đến + "Cập nhật lúc HH:mm"
 * - Tối đa 3 nút nhanh: Tạo sự kiện, Quét QR, Xuất Excel
 * - Cảnh báo / việc cần xử lý + Sự kiện gần đây
 */
export default function AdminOverviewPage() {
  const [data, setData] = useState<TenantAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<"checkin" | "export" | "lcd" | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/admin/overview")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Không tải được tổng quan");
        }
        return json as TenantAdminOverview;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || "Không tải được dữ liệu tổng quan");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 text-sm font-medium">
        {error || "Không tải được dữ liệu tổng quan."}
      </div>
    );
  }

  const { totals, alerts, quickLinks, recentEvents } = data;

  return (
    <div className="space-y-6">
      {/* Header + tối đa 3 nút nhanh (§18.17) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan toàn tổ chức</h1>
          <p className="text-xs text-slate-500 mt-1">
            Số liệu tổng hợp toàn tổ chức • Cập nhật lúc {totals.updatedAtHHmm}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {quickLinks.canCreateEvent && (
            <Link
              href="/admin/events/new"
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 transition-opacity"
              style={{ backgroundColor: "#0A2969" }}
            >
              + Tạo sự kiện
            </Link>
          )}
          {recentEvents.length > 1 ? (
            <button
              type="button"
              onClick={() => setPickerMode("checkin")}
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs cursor-pointer"
            >
              Quét QR
            </button>
          ) : (
            <Link
              href={
                quickLinks.latestCheckinEventId
                  ? `/checkin/${quickLinks.latestCheckinEventId}`
                  : "/admin/events"
              }
              prefetch={false}
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs"
            >
              Quét QR
            </Link>
          )}
          {recentEvents.length > 1 ? (
            <button
              type="button"
              onClick={() => setPickerMode("export")}
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs cursor-pointer"
            >
              Xuất Excel
            </button>
          ) : quickLinks.latestExportEventId ? (
            <a
              href={`/api/admin/events/${quickLinks.latestExportEventId}/export.xlsx`}
              download
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs"
            >
              Xuất Excel
            </a>
          ) : (
            <Link
              href="/admin/events"
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs"
            >
              Xuất Excel
            </Link>
          )}
          {recentEvents.length > 1 ? (
            <button
              type="button"
              onClick={() => setPickerMode("lcd")}
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs cursor-pointer"
            >
              Màn hình chào LCD
            </button>
          ) : (
            <Link
              href={
                recentEvents.length === 1
                  ? `/admin/events/${recentEvents[0].id}/wizard?step=4`
                  : "/admin/events/new?step=4"
              }
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs"
            >
              Màn hình chào LCD
            </Link>
          )}
        </div>
      </div>

      {/* 3 số lớn (§18.10, §10.9) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Đã đăng ký
          </span>
          <div
            className="text-5xl font-black mt-2 tracking-tight"
            style={{ color: "#0A2969" }}
          >
            {totals.registered}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            khách hợp lệ toàn tổ chức
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Đã đến
          </span>
          <div
            className="text-5xl font-black mt-2 tracking-tight"
            style={{ color: "#00D2D3" }}
          >
            {totals.checkedIn}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            đã check-in toàn tổ chức
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Chưa đến
          </span>
          <div className="text-5xl font-black text-amber-500 mt-2 tracking-tight">
            {totals.notArrived}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            chưa quét vé toàn tổ chức
          </span>
        </div>
      </div>

      {/* Cảnh báo / việc cần làm */}
      {alerts.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Việc cần xử lý</h2>
          <div className="space-y-2">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                  alert.severity === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-950"
                    : "bg-amber-50 border-amber-200 text-amber-950"
                }`}
              >
                <div>
                  <div className="text-xs font-bold">{alert.title}</div>
                  <div className="text-[11px] opacity-85 mt-0.5">
                    {alert.description}
                  </div>
                </div>
                <Link
                  href={alert.href}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 shrink-0"
                >
                  {alert.actionLabel}
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Danh sách sự kiện gần đây */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Sự kiện gần đây</h2>
          <Link
            href="/admin/events"
            className="text-xs font-bold text-blue-900 hover:underline"
          >
            Xem tất cả sự kiện →
          </Link>
        </div>

        {recentEvents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-700">
              Chưa có sự kiện nào trong hệ thống.
            </p>
            {quickLinks.canCreateEvent && (
              <Link
                href="/admin/events/new"
                className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold text-white"
                style={{ backgroundColor: "#0A2969" }}
              >
                + Tạo sự kiện mới
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentEvents.map((ev) => (
              <div
                key={ev.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/admin/events/${ev.id}/dashboard`}
                      className="text-sm font-bold text-slate-900 hover:text-blue-900 truncate"
                    >
                      {ev.name}
                    </Link>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                      {STATUS_LABELS[ev.status] || ev.status}
                    </span>
                    {ev.pendingCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                        {ev.pendingCount} chờ duyệt
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {formatVietnamCompactDateTime(ev.startsAt)} • {ev.location}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs shrink-0">
                  <span className="text-slate-600">
                    Đăng ký: <strong className="text-slate-900">{ev.registeredCount}</strong>
                  </span>
                  <span className="text-slate-600">
                    Đã đến: <strong className="text-emerald-700">{ev.checkedInCount}</strong>
                  </span>
                  <Link
                    href={`/admin/events/${ev.id}/dashboard`}
                    className="px-3 py-1.5 rounded-lg font-bold bg-slate-100 text-slate-800 hover:bg-slate-200"
                  >
                    Mở chi tiết
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal chọn sự kiện khi có nhiều sự kiện */}
      {pickerMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            pickerMode === "checkin"
              ? "Chọn sự kiện để Quét QR"
              : pickerMode === "lcd"
              ? "Chọn sự kiện để mở Màn hình chào LCD"
              : "Chọn sự kiện để Xuất Excel"
          }
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {pickerMode === "checkin"
                  ? "Chọn sự kiện để mở trang lễ tân"
                  : pickerMode === "lcd"
                  ? "Chọn sự kiện để mở Màn hình chào LCD"
                  : "Chọn sự kiện để xuất Excel"}
              </h3>
              <button
                type="button"
                onClick={() => setPickerMode(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {recentEvents.map((ev) =>
                pickerMode === "checkin" ? (
                  <Link
                    key={ev.id}
                    href={`/checkin/${ev.id}`}
                    onClick={() => setPickerMode(null)}
                    className="block rounded-xl border border-slate-200 px-3.5 py-2.5 hover:border-blue-900 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="text-xs font-bold text-slate-900">{ev.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {STATUS_LABELS[ev.status] || ev.status} • Đã đến {ev.checkedInCount}/{ev.registeredCount}
                    </div>
                  </Link>
                ) : pickerMode === "lcd" ? (
                  <Link
                    key={ev.id}
                    href={`/admin/events/${ev.id}/wizard?step=4`}
                    onClick={() => setPickerMode(null)}
                    className="block rounded-xl border border-slate-200 px-3.5 py-2.5 hover:border-blue-900 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="text-xs font-bold text-slate-900">{ev.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {STATUS_LABELS[ev.status] || ev.status} • Mở Bước 4: Màn hình chào &amp; Lễ tân
                    </div>
                  </Link>
                ) : (
                  <a
                    key={ev.id}
                    href={`/api/admin/events/${ev.id}/export.xlsx`}
                    download
                    onClick={() => setPickerMode(null)}
                    className="block rounded-xl border border-slate-200 px-3.5 py-2.5 hover:border-blue-900 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="text-xs font-bold text-slate-900">{ev.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {STATUS_LABELS[ev.status] || ev.status} • {ev.registeredCount} đăng ký
                    </div>
                  </a>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
