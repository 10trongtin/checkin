import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listSuperBillingOrders } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-11: GET /api/super/billing/orders (§7.3, Appendix E.11)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const data = await listSuperBillingOrders({
      status: sp.get("status"),
      kind: sp.get("kind"),
      tenantId: sp.get("tenantId"),
      from: sp.get("from"),
      to: sp.get("to"),
      search: sp.get("search"),
    });
    return NextResponse.json(data);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách đơn hàng");
  }
}
