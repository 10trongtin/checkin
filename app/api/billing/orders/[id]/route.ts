import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { isBillingEnabled } from "@/lib/billing/config";
import { getBillingOrderDetail } from "@/lib/billing/orders";
import { billingErrorResponse } from "../../_shared";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * B2-05: GET /api/billing/orders/[id] (§2.6, §6.3, §9.2, Appendix E.5).
 * Returns order detail for owning tenant; auto-expires overdue PENDING/PARTIALLY_PAID orders on read.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isBillingEnabled()) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Tính năng thanh toán chưa được bật." } },
      { status: 404 }
    );
  }

  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: { code: "ORDER_NOT_FOUND", message: "Không tìm thấy đơn hàng." } },
        { status: 404 }
      );
    }

    const order = await getBillingOrderDetail({
      orderId: id,
      tenantId: ctx.tenantId,
    });

    return NextResponse.json(order, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    return billingErrorResponse(error, "Không tải được thông tin đơn hàng.");
  }
}
