import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { LogoutButton } from "@/components/admin/logout-button";
import { getSessionPageUser } from "@/lib/auth/context";
import { isSaasEnabled } from "@/lib/saas/config";

export const metadata = {
  title: "Quản trị sự kiện | Picity Check-in",
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionPageUser();

  if (session?.role === "SUPER_ADMIN") {
    if (isSaasEnabled()) {
      redirect("/super");
    }

    return (
      <div
        className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4"
        style={{
          fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
        }}
      >
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 text-center">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-bold text-lg"
            style={{ backgroundColor: "#0A2969" }}
          >
            P
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Cổng quản trị sự kiện chỉ dành cho tài khoản tổ chức
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Bạn đang đăng nhập với vai trò{" "}
            <span className="font-semibold text-slate-900">SUPER_ADMIN</span> ({session.email}).
            Bảng điều phối SaaS (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">/super</code>)
            hiện đang tắt (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">SAAS_ENABLED != true</code>).
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <LogoutButton />
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Về trang đăng nhập
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <AdminNav />

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 min-w-0">
        {children}
      </main>
    </div>
  );
}
