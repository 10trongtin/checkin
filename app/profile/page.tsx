import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProfilePanel } from "@/components/auth/profile-panel";
import { getSessionPageUser } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tài khoản cá nhân | Check-in sự kiện",
};

export default async function StandaloneProfilePage() {
  const session = await getSessionPageUser();
  if (!session) {
    redirect("/login");
  }

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Đang tải…</div>}>
        <ProfilePanel backHref={session.role === "SUPER_ADMIN" ? "/super" : "/admin/events"} />
      </Suspense>
    </div>
  );
}
