import React from "react";
import { headers } from "next/headers";
import { resolveHostTarget } from "@/lib/saas/host";
import { SuspendedView } from "@/components/suspended-view";
import PublicEventLandingPage from "@/app/e/[eventSlug]/page";

export default async function HomePage() {
  const reqHeaders = await headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  const resolved = await resolveHostTarget(host);

  if (resolved.kind === "EVENT_SUBDOMAIN" && resolved.eventSlug) {
    if (resolved.tenantStatus === "SUSPENDED") {
      return <SuspendedView />;
    }
    return PublicEventLandingPage({
      params: Promise.resolve({ eventSlug: resolved.eventSlug }),
    });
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
        <h1 className="text-xl font-bold text-slate-900">Picity Check-in Platform</h1>
        <p className="text-sm text-slate-500">
          Nền tảng quản lý sự kiện, phát hành thiệp mời QR và check-in trực tuyến.
        </p>
      </div>
    </main>
  );
}
