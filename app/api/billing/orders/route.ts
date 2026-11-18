import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { isBillingEnabled } from "@/lib/billing/config";
import { createBillingOrder } from "@/lib/billing/orders";
import { billingErrorResponse, normalizePlanChoiceInput } from "../_shared";

/**
 * B2-04: POST /api/billing/orders (§2.6, §6.2, Appendix E.4).
 * Creates (or reuses unexpired PENDING) order for SUBSCRIPTION or single EVENT.
 * Never accepts `tier` from client for EVENT orders (server always forces SINGLE).
 * Never exposes internal plan codes in buyer response.
 */
export async function POST(request: NextRequest) {
  if (!isBillingEnabled()) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Tính năng thanh toán chưa được bật." } },
      { status: 404 }
    );
  }

  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json().catch(() => ({}));
    const rawKind = typeof body?.kind === "string" ? body.kind.trim().toUpperCase() : "SUBSCRIPTION";
    const kind: "SUBSCRIPTION" | "EVENT" = rawKind === "EVENT" ? "EVENT" : "SUBSCRIPTION";

    const normalizedPlan =
      kind === "SUBSCRIPTION"
        ? normalizePlanChoiceInput(body?.plan ?? body?.planChoice)
        : null;

    const order = await createBillingOrder({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      kind,
      plan: normalizedPlan || (typeof body?.plan === "string" ? body.plan : null),
      cycle: typeof body?.cycle === "string" ? body.cycle : null,
      eventId: typeof body?.eventId === "string" ? body.eventId : null,
      promoCode: typeof body?.promoCode === "string" ? body.promoCode : null,
      utmSource: typeof body?.utmSource === "string" ? body.utmSource : null,
      utmMedium: typeof body?.utmMedium === "string" ? body.utmMedium : null,
      utmCampaign: typeof body?.utmCampaign === "string" ? body.utmCampaign : null,
      originBaseUrl: request.nextUrl.origin,
    });

    return NextResponse.json(order, {
      status: order.reused ? 200 : 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    return billingErrorResponse(error, "Không thể tạo đơn thanh toán lúc này.");
  }
}
