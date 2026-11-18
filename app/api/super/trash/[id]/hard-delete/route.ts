import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { hardDeleteTrashItem, type TrashItemType } from "@/lib/super/trash";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

/**
 * API #51: POST /api/super/trash/[id]/hard-delete (§28.5)
 * Manual hard-delete after 30 days with 2-step confirmation (reason + confirmName).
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

    const result = await hardDeleteTrashItem({
      id,
      itemType,
      actorUserId: ctx.userId,
      reason: typeof body.reason === "string" ? body.reason : "",
      confirmName: typeof body.confirmName === "string" ? body.confirmName : "",
      ip: getClientIp(request),
    });

    return NextResponse.json({
      ...result,
      message: "Đã xoá cứng vĩnh viễn dữ liệu khỏi hệ thống.",
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xoá cứng dữ liệu");
  }
}
