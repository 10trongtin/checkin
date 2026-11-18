import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { restoreTrashItem, type TrashItemType } from "@/lib/super/trash";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

/**
 * API #51: POST /api/super/trash/[id]/restore (§28.5)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const itemType: TrashItemType =
      body.itemType === "EVENT" ? "EVENT" : "REGISTRATION";

    const result = await restoreTrashItem({
      id,
      itemType,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      ip: getClientIp(request),
    });

    return NextResponse.json({
      ...result,
      message: "Đã khôi phục dữ liệu từ Thùng rác thành công.",
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi khôi phục dữ liệu");
  }
}
