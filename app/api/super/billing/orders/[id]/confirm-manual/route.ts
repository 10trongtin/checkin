import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { confirmManualBillingOrder } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-12: POST /api/super/billing/orders/[id]/confirm-manual (§7.3, Appendix E.12)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const order = await confirmManualBillingOrder({
      orderId: id,
      actorUserId: ctx.userId,
      bankRef: body.bankRef ?? null,
      note: body.note ?? null,
      ip: getClientIp(request),
    });
    return NextResponse.json({
      success: true,
      order,
      message: `Đã xác nhận thanh toán thủ công cho đơn ${order.orderDisplayCode}.`,
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xác nhận thanh toán thủ công");
  }
}
