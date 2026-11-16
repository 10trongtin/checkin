import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { searchTenantPortal } from "@/lib/admin/search";

/**
 * GET /api/admin/search?q=... — Ctrl+K Global Search cô lập theo tenant (tối đa 8 kết quả) (§18.17).
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST", "VIEWER"]);

    const q = request.nextUrl.searchParams.get("q") || "";
    const results = await searchTenantPortal(
      ctx.tenantId,
      ctx.userId,
      ctx.role,
      q
    );
    return NextResponse.json({ results });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thực hiện được tìm kiếm",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
