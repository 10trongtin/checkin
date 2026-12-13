import React, { Suspense } from "react";
import { ProfilePanel } from "@/components/auth/profile-panel";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tài khoản cá nhân | Check-in sự kiện",
};

export default function AdminProfilePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Đang tải…</div>}>
      <ProfilePanel backHref="/admin/events" />
    </Suspense>
  );
}
