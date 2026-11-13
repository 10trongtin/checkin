import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { processInviteImport } from "@/lib/admin/invites";

/**
 * API #27: POST /api/admin/events/[id]/invites/import (§9.3, §25.4)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: { code: "FILE_REQUIRED", message: "Vui lòng chọn tệp Excel để nhập danh sách" } },
        { status: 422 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await processInviteImport(ctx.tenantId, id, ctx.userId, buffer);

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý nhập danh sách mời từ Excel",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
