"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * 3 tab chuẩn trong trang chi tiết sự kiện + 2 nút mở riêng (§10.9 & §18.17):
 * Tabs: Tổng quan sự kiện / Đăng ký / Cấu hình sự kiện
 * Nút riêng: Mở trang lễ tân | Mở màn chào
 */
export function EventTabsBar({ eventId }: { eventId: string }) {
  const pathname = usePathname() || "";

  const isOverview = pathname === `/admin/events/${eventId}/dashboard`;
  const isReg =
    pathname.startsWith(`/admin/events/${eventId}/registrations`) ||
    pathname.startsWith(`/admin/events/${eventId}/approvals`);
  const isSettings =
    pathname.startsWith(`/admin/events/${eventId}/wizard`) ||
    pathname.startsWith(`/admin/events/${eventId}/domains`) ||
    pathname.startsWith(`/admin/events/${eventId}/embed`);

  const tabs = [
    {
      label: "Tổng quan sự kiện",
      href: `/admin/events/${eventId}/dashboard`,
      active: isOverview,
    },
    {
      label: "Đăng ký",
      href: `/admin/events/${eventId}/registrations`,
      active: isReg,
    },
    {
      label: "Cấu hình sự kiện",
      href: `/admin/events/${eventId}/wizard`,
      active: isSettings,
    },
  ];

  return (
    <div className="mb-5 bg-white border border-slate-200 rounded-2xl px-3 py-2.5 shadow-xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav
          aria-label="Tab chi tiết sự kiện"
          className="flex flex-wrap items-center gap-1"
        >
          {tabs.map((tab) => (
            <Link
              key={tab.label}
              href={tab.href}
              prefetch={false}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                tab.active
                  ? "text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
              style={tab.active ? { backgroundColor: "#0A2969" } : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        {/* 2 nút riêng ngoài tab: Mở trang lễ tân + Mở màn chào */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/checkin/${eventId}`}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors"
          >
            Mở trang lễ tân
          </Link>
          <a
            href={`/api/admin/events/${eventId}/lcd-open`}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 transition-opacity"
            style={{ backgroundColor: "#0A2969" }}
          >
            Mở màn chào
          </a>
        </div>
      </div>

      {/* Lối tắt tầng 2 theo ngữ cảnh tab */}
      {(isReg || isSettings) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-1.5 border-t border-slate-100">
          {isReg && (
            <>
              <Link
                href={`/admin/events/${eventId}/registrations`}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  pathname.includes("/registrations")
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Danh sách khách
              </Link>
              <Link
                href={`/admin/events/${eventId}/approvals`}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  pathname.includes("/approvals")
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Chờ duyệt
              </Link>
            </>
          )}
          {isSettings && (
            <>
              <Link
                href={`/admin/events/${eventId}/wizard`}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  pathname.includes("/wizard")
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Wizard 5 bước
              </Link>
              <Link
                href={`/admin/events/${eventId}/wizard?step=2#wizard-step2-customfields`}
                className="px-2.5 py-1 rounded-lg font-semibold text-slate-600 hover:bg-slate-100"
              >
                Trường đăng ký
              </Link>
              <Link
                href={`/admin/events/${eventId}/domains`}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  pathname.includes("/domains")
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Tên miền riêng
              </Link>
              <Link
                href={`/admin/events/${eventId}/embed`}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  pathname.includes("/embed")
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Nhúng biểu mẫu
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
