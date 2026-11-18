import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getSystemLockdownState, setSystemLockdown } from "@/lib/super/system-settings";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

/**
 * API #52: GET & POST /api/super/lockdown (§28.6)
 * Super Admin emergency system-wide lockdown toggle.
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const state = await getSystemLockdownState();
    return NextResponse.json(state);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi kiểm tra trạng thái khoá khẩn cấp");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Trường enabled phải là boolean" } },
        { status: 422 }
      );
    }

    const result = await setSystemLockdown({
      actorUserId: ctx.userId,
      enabled: body.enabled,
      reason: typeof body.reason === "string" ? body.reason : "",
      keepSessionId: ctx.sessionId ?? null,
      ip: getClientIp(request),
    });

    return NextResponse.json({
      ...result,
      message: result.enabled
        ? "Đã bật khoá khẩn cấp toàn hệ thống và thu hồi mọi phiên đăng nhập khác."
        : "Đã tắt khoá khẩn cấp. Hệ thống đã hoạt động bình thường trở lại.",
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật trạng thái khoá khẩn cấp");
  }
}
