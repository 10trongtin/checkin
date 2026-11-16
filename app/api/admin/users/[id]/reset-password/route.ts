import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { adminResetTenantUserPassword } from "@/lib/admin/users";

/**
 * API #16: POST /api/admin/users/[id]/reset-password (§11.2)
 * Sends a 1h reset link via SYSTEM email and sets mustChangePassword=true.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;
    const result = await adminResetTenantUserPassword(
      ctx.tenantId,
      ctx.userId,
      targetUserId
    );

    return NextResponse.json({ resetStatus: result }, { status: 200 });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_ERROR",
          message: error.message || "Không thể gửi liên kết đặt lại mật khẩu.",
        },
      },
      { status }
    );
  }
}
