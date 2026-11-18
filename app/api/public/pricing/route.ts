import { NextResponse } from "next/server";
import { isBillingEnabled } from "@/lib/billing/config";
import { getPublicPricingData } from "@/lib/billing/pricing";

export const dynamic = "force-dynamic";

/**
 * B2-01: GET /api/public/pricing (§2.1, §2.2, §2.6, §5.2, Appendix E.1).
 * Public endpoint returning active plan prices, effective limits, trialDays, and SINGLE event tier.
 * Never returns system plan codes (STANDARD/PREMIUM/CUSTOM/INTERNAL).
 */
export async function GET() {
  if (!isBillingEnabled()) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Tính năng bảng giá chưa được bật." } },
      { status: 404 }
    );
  }

  try {
    const payload = await getPublicPricingData();
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error?.code || "INTERNAL_SERVER_ERROR",
          message: error?.message || "Không tải được bảng giá dịch vụ.",
        },
      },
      { status: error?.statusCode || 500 }
    );
  }
}
