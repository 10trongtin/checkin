import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { updateTenant } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #21: PATCH /api/super/tenants/[id] (§9.3, §10.6, §17.8, §17.9)
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json();

    const updated = await updateTenant(
      ctx.userId,
      id,
      {
        name: body.name,
        status: body.status,
        plan: body.plan,
        planLimits: body.planLimits,
      },
      getClientIp(request)
    );

    return NextResponse.json({ tenant: updated });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 && error.code === "NOT_FOUND"
            ? "Not Found"
            : error.message || "Không thể cập nhật tổ chức",
        },
      },
      { status }
    );
  }
}
