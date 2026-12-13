import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSuperAdminPageContext } from "@/lib/auth/context";
import { LogoutButton } from "@/components/admin/logout-button";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Điều phối hệ thống | Check-in sự kiện",
  robots: { index: false, follow: false },
};

export default async function SuperLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getSuperAdminPageContext();
  if (!ctx) {
    notFound();
  }

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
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
                HỆ THỐNG SAAS
              </span>
              <span
                className="text-[10px] uppercase font-bold tracking-widest leading-none mt-1"
                style={{ color: "#00D2D3" }}
              >
                Super Admin Console
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <Link
              href="/profile"
              title="Tài khoản cá nhân & Bảo mật"
              className="hidden sm:flex flex-col text-right px-2.5 py-1 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <span className="text-xs font-semibold text-slate-900">
                {ctx.name}
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                {ctx.email} • SUPER_ADMIN
              </span>
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
