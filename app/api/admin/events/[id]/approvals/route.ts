import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { listPendingApprovals } from "@/lib/registration/approval";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const items = await listPendingApprovals(id, ctx.tenantId);
    return NextResponse.json({ items, total: items.length });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi khi lấy danh sách chờ duyệt",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
