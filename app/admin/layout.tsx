import React from "react";
import Link from "next/link";

export const metadata = {
  title: "Quản trị sự kiện | Picity Check-in",
};

import { LogoutButton } from "@/components/admin/logout-button";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-8">
            <Link href="/admin/events" className="flex items-center space-x-2.5">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-base shadow-sm"
                style={{ backgroundColor: "#0A2969" }}
              >
                P
              </div>
              <div className="flex flex-col">
                <span
                  className="font-bold text-base tracking-tight leading-none"
                  style={{ color: "#0A2969" }}
                >
                  PICITY
                </span>
                <span
                  className="text-[10px] uppercase font-bold tracking-widest leading-none mt-1"
                  style={{ color: "#00D2D3" }}
                >
                  Check-in Portal
                </span>
              </div>
            </Link>

            <nav className="hidden md:flex items-center space-x-1">
              <Link
                href="/admin/events"
                className="px-3.5 py-2 rounded-lg text-sm font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                Sự kiện
              </Link>
              <Link
                href="/admin/users"
                className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                Người dùng
              </Link>
              <Link
                href="/admin/audit-logs"
                className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                Nhật ký hoạt động
              </Link>
              <Link
                href="/admin/settings/email"
                className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                Tích hợp Email
              </Link>
            </nav>
          </div>

          <div className="flex items-center space-x-3">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-slate-900">Ban Tổ Chức Picity</span>
              <span className="text-[11px] text-slate-500 font-medium">Quản trị viên</span>
            </div>
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-xs"
              style={{ backgroundColor: "#0A2969" }}
            >
              AD
            </div>
            <LogoutButton />
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{children}</main>
    </div>
  );
}
