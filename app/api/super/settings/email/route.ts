import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  getSystemEmailSettingsView,
  updateSystemEmailSettings,
} from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * GET & PATCH /api/super/settings/email (§10.6, §17.8)
 * Manages system-level email settings (scope = SYSTEM).
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const settings = await getSystemEmailSettingsView();
    return NextResponse.json({ settings });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Lỗi tải cấu hình email hệ thống",
        },
      },
      { status }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();

    const settings = await updateSystemEmailSettings(
      ctx.userId,
      body,
      getClientIp(request)
    );

    return NextResponse.json({
      settings,
      message: "Cập nhật cấu hình email hệ thống thành công",
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Lỗi lưu cấu hình email hệ thống",
        },
      },
      { status }
    );
  }
}
