import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import {
  createFeatureGrant,
  listFeatureGrants,
  revokeFeatureGrant,
} from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * Super Admin Nhóm 11: GET / POST / DELETE /api/super/billing/grants (§3.5)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const tenantId = request.nextUrl.searchParams.get("tenantId");
    const grants = await listFeatureGrants(tenantId);
    return NextResponse.json({ grants });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách cấp quyền tính năng");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const grant = await createFeatureGrant({
      actorUserId: ctx.userId,
      tenantId: String(body.tenantId || ""),
      feature: String(body.feature || ""),
      reason: String(body.reason || ""),
      ip: getClientIp(request),
    });
    return NextResponse.json({ grant }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cấp quyền tính năng");
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const body = await request.json().catch(() => ({}));
    const grantId = String(sp.get("id") || body.grantId || body.id || "");
    const revokeReason = String(
      sp.get("reason") || body.revokeReason || body.reason || ""
    );

    const grant = await revokeFeatureGrant({
      actorUserId: ctx.userId,
      grantId,
      revokeReason,
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, grant });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi thu hồi quyền tính năng");
  }
}
