import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { createRefundRequest, listSuperRefunds } from "@/lib/super/refunds";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-23 (GET) & B2-20 (POST): /api/super/billing/refunds (§7.6, Appendix E.20, E.23)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const status = request.nextUrl.searchParams.get("status");
    const data = await listSuperRefunds(status);
    return NextResponse.json(data);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách hoàn tiền");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const refund = await createRefundRequest({
      actorUserId: ctx.userId,
      orderId: body.orderId ?? null,
      unmatchedPaymentId: body.unmatchedPaymentId ?? null,
      amountVnd: body.amountVnd,
      reason: body.reason || "",
      ip: getClientIp(request),
    });
    return NextResponse.json({ refund }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo yêu cầu hoàn tiền");
  }
}
