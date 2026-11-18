import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { createPromoCode, listPromoCodes } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-18: GET & POST /api/super/billing/promo-codes (§2.5, §7.5, Appendix E.18)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const promoCodes = await listPromoCodes();
    return NextResponse.json({ promoCodes });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách mã khuyến mãi");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const promoCode = await createPromoCode({
      actorUserId: ctx.userId,
      code: body.code,
      discountType: body.discountType,
      discountValue: body.discountValue,
      appliesToPlan: body.appliesToPlan,
      appliesToCycle: body.appliesToCycle,
      validFrom: body.validFrom,
      validTo: body.validTo,
      maxUses: body.maxUses,
      maxUsesPerTenant: body.maxUsesPerTenant,
      isActive: body.isActive,
      note: body.note,
      ip: getClientIp(request),
    });
    return NextResponse.json({ promoCode }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo mã khuyến mãi");
  }
}
