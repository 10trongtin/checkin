import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { exportEventExcelBuffer, getAdminEvent } from "@/lib/admin/events";

/**
 * API #13: GET /api/admin/events/[id]/export.xlsx (§9.3, §10.4)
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

    const eventData = await getAdminEvent(ctx.tenantId, id);
    if (!eventData) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const buffer = await exportEventExcelBuffer(ctx.tenantId, id);

    // Format timestamp YYYYMMDD-HHmm
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const filename = `dang-ky-${eventData.event.slug}-${timestamp}.xlsx`;

    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xuất tệp Excel",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
