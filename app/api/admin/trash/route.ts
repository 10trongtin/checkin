import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { listTrashItems, type TrashItemType } from "@/lib/super/trash";

/**
 * API #51: GET /api/admin/trash (§28.5, §28.14)
 * Tenant Admin sees only their own tenant's soft-deleted items.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const sp = request.nextUrl.searchParams;
    const rawType = (sp.get("type") || "ALL").toUpperCase();
    const itemType: "ALL" | TrashItemType =
      rawType === "EVENT" || rawType === "REGISTRATION" ? rawType : "ALL";
    const q = sp.get("q") || undefined;

    const items = await listTrashItems({
      tenantId: ctx.tenantId,
      itemType,
      q,
    });
    return NextResponse.json({ items });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tải Thùng rác tổ chức",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
