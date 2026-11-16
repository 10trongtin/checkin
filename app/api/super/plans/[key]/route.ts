import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { updatePlanCatalogEntry } from "@/lib/super/plans";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ key: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { key } = await context.params;
    const body = await request.json();
    const plan = await updatePlanCatalogEntry(ctx.userId, key, body, getClientIp(request));
    return NextResponse.json({ plan });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật gói dịch vụ");
  }
}
