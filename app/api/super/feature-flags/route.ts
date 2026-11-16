import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { FEATURE_FLAG_DEFINITIONS, listFeatureFlags, setFeatureFlag } from "@/lib/super/feature-flags";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const tenantId = request.nextUrl.searchParams.get("tenantId") || undefined;
    const tenants = await listFeatureFlags(tenantId);
    return NextResponse.json({ definitions: FEATURE_FLAG_DEFINITIONS, tenants });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải feature flags");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const result = await setFeatureFlag(ctx.userId, body, getClientIp(request));
    return NextResponse.json(result);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật feature flag");
  }
}
