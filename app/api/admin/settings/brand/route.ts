import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import {
  getTenantBrandSettings,
  updateTenantBrandSettings,
} from "@/lib/admin/brand-settings";

/**
 * API #23: GET & PATCH /api/admin/settings/brand (§9.3, §19.3)
 * Role: ADMIN ONLY
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const view = await getTenantBrandSettings(ctx.tenantId);
    return NextResponse.json(view);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy cấu hình thương hiệu",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json();
    const updated = await updateTenantBrandSettings(ctx.tenantId, ctx.userId, {
      logoUrl: body.logoUrl,
      primaryColor: body.primaryColor,
      secondaryColor: body.secondaryColor,
      fontKey: body.fontKey,
    });

    return NextResponse.json({
      ...updated,
      message: "Cập nhật thương hiệu thành công",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật thương hiệu",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
