import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { generateInviteTemplateBuffer } from "@/lib/admin/invites";

/**
 * API #27: GET /api/admin/events/[id]/invites/template.xlsx (§9.3, §25.4)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    const buffer = generateInviteTemplateBuffer();

    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="mau-danh-sach-khach-moi.xlsx"',
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tạo tệp mẫu danh sách mời",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
