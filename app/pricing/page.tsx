import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing/config";
import { getPublicPricingData } from "@/lib/billing/pricing";
import { SalesLanding } from "@/components/billing/sales-landing";
import { CookieConsentGtag } from "@/components/billing/cookie-consent-gtag";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bảng giá & Dùng thử | Check-in sự kiện",
  description:
    "Nền tảng check-in sự kiện bằng vé QR và màn chào sự kiện. Dùng thử miễn phí, thanh toán VietQR, không tự động trừ tiền.",
};

/**
 * Public Sales & Pricing Page (§5.1, §5.2, §5.4).
 * Marketing page remains visible even when maintenanceMode is enabled (§0.2).
 * Returns 404 when BILLING_ENABLED is false (§0.5, P2-17).
 */
export default async function PricingPage() {
  if (!isBillingEnabled()) {
    notFound();
  }

  const pricing = await getPublicPricingData();
  const hasDemoVideo = fs.existsSync(path.join(process.cwd(), "public", "videos", "demo.mp4"));
  const gaMeasurementId = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() || null;

  return (
    <>
      <SalesLanding pricing={pricing} hasDemoVideo={hasDemoVideo} />
      <CookieConsentGtag gaMeasurementId={gaMeasurementId} />
    </>
  );
}
