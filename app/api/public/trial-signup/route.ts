import { NextRequest, NextResponse } from "next/server";
import { isBillingEnabled } from "@/lib/billing/config";
import { submitTrialSignup } from "@/lib/billing/trial";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * B2-02: POST /api/public/trial-signup (§4.1, §4.3, §12, Appendix E.2).
 * Public endpoint — creates PENDING trial_signups row and sends verification email directly.
 * Never creates a tenant at this step and never reveals if email already exists.
 */
export async function POST(request: NextRequest) {
  if (!isBillingEnabled()) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Tính năng đăng ký thử chưa được bật." } },
      { status: 404 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const ip = getClientIp(request);

    const result = await submitTrialSignup({
      companyName: typeof body?.companyName === "string" ? body.companyName : "",
      contactName: typeof body?.contactName === "string" ? body.contactName : "",
      phone: typeof body?.phone === "string" ? body.phone : "",
      email: typeof body?.email === "string" ? body.email : "",
      consentAccepted: body?.consentAccepted === true,
      captchaToken: typeof body?.captchaToken === "string" ? body.captchaToken : null,
      utmSource: typeof body?.utmSource === "string" ? body.utmSource : null,
      utmMedium: typeof body?.utmMedium === "string" ? body.utmMedium : null,
      utmCampaign: typeof body?.utmCampaign === "string" ? body.utmCampaign : null,
      ip,
      originBaseUrl: request.nextUrl.origin,
    });

    return NextResponse.json({ message: result.message }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error?.code || "INTERNAL_SERVER_ERROR",
          message: error?.message || "Không thể xử lý yêu cầu đăng ký thử lúc này.",
        },
      },
      { status: error?.statusCode || 500 }
    );
  }
}
