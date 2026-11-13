import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { getEventDomainStatus } from "@/lib/saas/domains";

/**
 * GET /api/admin/events/[id]/domains/[domainId]/status (API #19)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; domainId: string }> }
) {
  try {
    const { id, domainId } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const result = await getEventDomainStatus(ctx.tenantId, id, domainId);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi kiểm tra trạng thái tên miền",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
