import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { restoreTrashItem, type TrashItemType } from "@/lib/super/trash";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #51: POST /api/admin/trash/[id]/restore (§28.5, §28.14)
 * Tenant Admin 1-click restore strictly scoped to their own tenantId.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const itemType: TrashItemType =
      body.itemType === "EVENT" ? "EVENT" : "REGISTRATION";

    const result = await restoreTrashItem({
      id,
      itemType,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      scopedTenantId: ctx.tenantId,
      ip: getClientIp(request),
    });

    return NextResponse.json({
      ...result,
      message: "Đã khôi phục dữ liệu thành công.",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi khôi phục dữ liệu",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
