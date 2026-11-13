import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import {
  getTenantEmailSettings,
  updateTenantEmailSettings,
} from "@/lib/admin/email-settings";

/**
 * API #15: GET & PATCH /api/admin/settings/email (§9.3, §10.5)
 * Role: ADMIN ONLY (BTC/ORGANIZER does not see or access this tab).
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    // §11, §10.5: Admin only
    requireRole(ctx, ["ADMIN"]);

    const checkDns = request.nextUrl.searchParams.get("checkDns") === "1";
    const settings = await getTenantEmailSettings(ctx.tenantId, { checkDns });
    return NextResponse.json({ settings });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy cấu hình email",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    // §11, §10.5: Admin only
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json();
    const updated = await updateTenantEmailSettings(ctx.tenantId, ctx.userId, body);

    return NextResponse.json({
      settings: updated,
      message: "Cập nhật cấu hình email thành công",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật cấu hình email",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
