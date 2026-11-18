import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { getSuperBillingSettings, updateSuperBillingSettings } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * Super Admin Nhóm 11: GET & PATCH /api/super/billing/settings (§7.2, §7.6, §5.6)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const settings = await getSuperBillingSettings();
    return NextResponse.json(settings);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải cấu hình bán hàng");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const settings = await updateSuperBillingSettings({
      actorUserId: ctx.userId,
      body,
      ip: getClientIp(request),
    });
    return NextResponse.json(settings);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi lưu cấu hình bán hàng");
  }
}
