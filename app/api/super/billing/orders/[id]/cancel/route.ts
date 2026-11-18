import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { cancelPendingBillingOrder } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * POST /api/super/billing/orders/[id]/cancel (§7.3)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const order = await cancelPendingBillingOrder({
      orderId: id,
      actorUserId: ctx.userId,
      reason: body.reason || "",
      ip: getClientIp(request),
    });
    return NextResponse.json({
      success: true,
      order,
      message: `Đã huỷ đơn ${order.orderDisplayCode}.`,
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi huỷ đơn hàng");
  }
}
