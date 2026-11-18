import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { decideRefundRequest } from "@/lib/super/refunds";
import { SuperBillingError } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-21: POST /api/super/billing/refunds/[id]/decision (§7.6, Appendix E.21)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    if (body.decision !== "APPROVE" && body.decision !== "REJECT") {
      throw new SuperBillingError(
        "Quyết định chỉ nhận APPROVE hoặc REJECT.",
        422,
        "INVALID_DECISION"
      );
    }

    const refund = await decideRefundRequest({
      refundId: id,
      actorUserId: ctx.userId,
      decision: body.decision,
      rejectedReason: body.rejectedReason ?? null,
      ip: getClientIp(request),
    });
    return NextResponse.json({ refund });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xử lý phê duyệt hoàn tiền");
  }
}
