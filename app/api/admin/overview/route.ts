import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { getTenantAdminOverview } from "@/lib/admin/overview";

/**
 * GET /api/admin/overview — 3 số lớn Tổng quan + Cảnh báo + Badge menu cho Tenant Admin Portal (§10.9, §18.17).
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST", "VIEWER"]);

    const overview = await getTenantAdminOverview(
      ctx.tenantId,
      ctx.userId,
      ctx.role
    );
    return NextResponse.json(overview);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không tải được tổng quan cổng quản trị",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
