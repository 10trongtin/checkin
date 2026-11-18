import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { getPromoCodeDetail, updatePromoCode } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-19: GET & PATCH /api/super/billing/promo-codes/[id] (§2.5, §7.5, Appendix E.19)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await getSuperAdminContext(request);
    const { id } = await context.params;
    const promoCode = await getPromoCodeDetail(id);
    return NextResponse.json({ promoCode });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải chi tiết mã khuyến mãi");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const promoCode = await updatePromoCode({
      promoId: id,
      actorUserId: ctx.userId,
      body,
      ip: getClientIp(request),
    });
    return NextResponse.json({ promoCode });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật mã khuyến mãi");
  }
}
