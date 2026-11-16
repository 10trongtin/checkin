import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { resendTenantAdminInvite } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #21: POST /api/super/tenants/[id]/resend-invite (§17.8)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const targetUserId = typeof body?.userId === "string" ? body.userId : undefined;

    const result = await resendTenantAdminInvite(
      ctx.userId,
      id,
      targetUserId,
      getClientIp(request)
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message:
            status === 404 && error.code === "NOT_FOUND"
              ? "Not Found"
              : error.message || "Không thể gửi lại email mời",
        },
      },
      { status }
    );
  }
}
