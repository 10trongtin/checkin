import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { getAdminEventStats } from "@/lib/admin/events";

/**
 * API #14: GET /api/admin/events/[id]/stats (§9.3, §10.4)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const stats = await getAdminEventStats(ctx.tenantId, id, {
      maskPhones: ctx.role === "RECEPTIONIST",
    });
    if (!stats) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    return NextResponse.json(stats);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy số liệu thống kê sự kiện",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
