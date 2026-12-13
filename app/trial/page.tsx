import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing/config";
import { getSystemSettings } from "@/lib/super/system-settings";
import { TrialSignupForm } from "@/components/billing/trial-signup-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Đăng ký dùng thử | Check-in sự kiện",
  description:
    "Tạo tài khoản dùng thử miễn phí Check-in sự kiện không cần thẻ thanh toán.",
};

/**
 * Public Trial Signup Page (§4.1, §4.3).
 * Follows maintenanceMode like public event forms (§0.2, §4.1 step 8).
 * Returns 404 when BILLING_ENABLED is false (§0.5, P2-17).
 */
export default async function TrialSignupPage() {
  if (!isBillingEnabled()) {
    notFound();
  }

  const sysSettings = await getSystemSettings();
  if (sysSettings.operational.maintenanceMode) {
    return (
      <main
        className="min-h-screen bg-slate-50 flex items-center justify-center p-4"
        style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
      >
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-3">
          <h1 className="text-xl font-bold text-slate-900">Hệ thống đang bảo trì</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Trang đăng ký dùng thử đang được nâng cấp định kỳ. Quý khách vui lòng quay lại sau ít
            phút.
          </p>
        </div>
      </main>
    );
  }

  const trialDays = Math.min(30, Math.max(1, Number(sysSettings.operational.trialDays) || 14));

  return (
    <main
      className="min-h-screen bg-slate-50 flex items-center justify-center p-4 py-10"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <div className="w-full max-w-md">
        <TrialSignupForm trialDays={trialDays} />
      </div>
    </main>
  );
}
