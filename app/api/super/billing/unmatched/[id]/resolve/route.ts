import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { resolveUnmatchedPayment, SuperBillingError } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-15: POST /api/super/billing/unmatched/[id]/resolve (§6.3, §7.3, Appendix E.15)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const action = body.action;
    if (action !== "APPLY_TO_NEW_ORDER" && action !== "MARK_REFUNDED") {
      throw new SuperBillingError(
        "Hành động không hợp lệ (chỉ nhận APPLY_TO_NEW_ORDER hoặc MARK_REFUNDED).",
        422,
        "INVALID_ACTION"
      );
    }

    const result = await resolveUnmatchedPayment({
      unmatchedId: id,
      actorUserId: ctx.userId,
      action,
      note: body.note || "",
      tenantId: body.tenantId ?? null,
      targetOrderId: body.targetOrderId ?? null,
      kind: body.kind,
      plan: body.plan,
      cycle: body.cycle,
      eventId: body.eventId ?? null,
      ip: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      ...result,
      message:
        action === "APPLY_TO_NEW_ORDER"
          ? "Đã áp dụng khoản tiền chưa khớp vào đơn hàng."
          : "Đã đánh dấu đã hoàn tiền cho khoản giao dịch chưa khớp.",
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xử lý giao dịch chưa khớp");
  }
}
