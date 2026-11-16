import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { updateSuperAdmin } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #34: PATCH /api/super/admins/[id] (§10.6, §11)
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));

    const result = await updateSuperAdmin(
      ctx.userId,
      id,
      {
        name: body.name,
        isActive: body.isActive,
        action: body.action,
      },
      getClientIp(request)
    );

    return NextResponse.json(result);
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message:
            status === 404 && error.code === "NOT_FOUND"
              ? "Not Found"
              : error.message || "Không thể cập nhật Super Admin",
        },
      },
      { status }
    );
  }
}
