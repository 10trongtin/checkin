import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { listEventRegistrations } from "@/lib/admin/registrations";

/**
 * API #11: GET /api/admin/events/[id]/registrations (§9.3, §11)
 * Pagination + search/agencyId/status filters.
 * BTC+ / VIEWER receive full phone & email; RECEPTIONIST receives masked phone & email.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    const allowedRoles = ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST", "VIEWER"] as const;
    requireRole(ctx, [...allowedRoles]);
    await requireEventAccess(ctx, id, [...allowedRoles]);

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || undefined;
    const agencyId = searchParams.get("agencyId") || undefined;
    const status = searchParams.get("status") || undefined;
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "20", 10);

    const data = await listEventRegistrations({
      tenantId: ctx.tenantId,
      eventId: id,
      viewerRole: ctx.role,
      search,
      agencyId,
      status,
      page,
      pageSize,
    });

    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy danh sách đăng ký",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
