import React from "react";
import { headers } from "next/headers";
import { permanentRedirect } from "next/navigation";
import { resolveHostTarget, getAppPathBaseUrl } from "@/lib/saas/host";
import { isBillingEnabled } from "@/lib/billing/config";
import { SuspendedView } from "@/components/suspended-view";
import PublicEventLandingPage from "@/app/e/[eventSlug]/page";
import PricingPage from "@/app/pricing/page";

export default async function HomePage() {
  const reqHeaders = await headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  const resolved = await resolveHostTarget(host);

  if (resolved.kind === "SALES_HOST" && isBillingEnabled()) {
    return PricingPage();
  }

  if (resolved.kind === "INFEASIBLE_EVENT_SUBDOMAIN" && resolved.eventSlug) {
    const base = (resolved.fallbackBaseUrl || getAppPathBaseUrl()).replace(/\/+$/, "");
    permanentRedirect(`${base}/e/${resolved.eventSlug}`);
  }

  if (
    (resolved.kind === "EVENT_SUBDOMAIN" || resolved.kind === "EVENT_CUSTOM_DOMAIN") &&
    resolved.eventSlug
  ) {
    if (resolved.tenantStatus === "SUSPENDED") {
      return <SuspendedView />;
    }
    return PublicEventLandingPage({
      params: Promise.resolve({ eventSlug: resolved.eventSlug }),
    });
  }

  if (resolved.kind === "DOMAIN_CONFIGURING") {
    return (
      <main
        className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900"
        style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
      >
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 shadow-sm text-center space-y-2">
          <h1 className="text-lg font-bold text-slate-900">Tên miền đang được cấu hình</h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            Tên miền này đang chờ hoàn tất thiết lập kết nối và bảo mật. Vui lòng quay lại sau ít phút.
          </p>
        </div>
      </main>
    );
  }

  if (resolved.kind === "UNKNOWN_HOST") {
    return (
      <main
        className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900"
        style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
      >
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 shadow-sm text-center space-y-2">
          <div className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-bold">
            404 • DOMAIN_NOT_FOUND
          </div>
          <h1 className="text-lg font-bold text-slate-900">Không tìm thấy trang sự kiện</h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            Tên miền truy cập chưa được gán cho sự kiện nào trên hệ thống.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 p-8 shadow-sm text-center space-y-3">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-bold text-lg"
          style={{ backgroundColor: "#0A2969" }}
        >
          P
        </div>
        <h1 className="text-xl font-bold text-slate-900">Hệ thống quản lý đăng ký và check-in sự kiện</h1>
        <p className="text-sm text-slate-500">
          Nền tảng quản lý sự kiện, phát hành thiệp mời QR và check-in trực tuyến.
        </p>
      </div>
    </main>
  );
}
