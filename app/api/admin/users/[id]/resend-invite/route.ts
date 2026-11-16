import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { resendTenantUserInvite } from "@/lib/admin/users";

/**
 * API #16: POST /api/admin/users/[id]/resend-invite (§11.1)
 * Sends a fresh 48h password setup link via SYSTEM email and invalidates the old link.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;
    const inviteStatus = await resendTenantUserInvite(
      ctx.tenantId,
      ctx.userId,
      targetUserId
    );

    return NextResponse.json({ inviteStatus }, { status: 200 });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_ERROR",
          message: error.message || "Không thể gửi lại lời mời đặt mật khẩu.",
        },
      },
      { status }
    );
  }
}
