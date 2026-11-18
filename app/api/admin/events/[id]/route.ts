import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { getAdminEvent, updateAdminEvent } from "@/lib/admin/events";

/**
 * API #10: GET /api/admin/events/[id] & PATCH /api/admin/events/[id] (§9.3, §10.3, §19.2)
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

    const data = await getAdminEvent(ctx.tenantId, id);
    if (!data) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy thông tin sự kiện",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json();
    const updated = await updateAdminEvent(ctx.tenantId, ctx.userId, id, body);

    return NextResponse.json({ event: updated });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật sự kiện",
          ...(error.suggestion ? { suggestion: error.suggestion } : {}),
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
