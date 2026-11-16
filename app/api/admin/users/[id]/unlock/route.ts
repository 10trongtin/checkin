import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { unlockTenantUser } from "@/lib/admin/users";

/**
 * API #16: POST /api/admin/users/[id]/unlock (§11.1, §12.3)
 * Clears temporary brute-force lockout (`failedLoginCount=0, lockedUntilAt=NULL`).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;
    const result = await unlockTenantUser(ctx.tenantId, ctx.userId, targetUserId);
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_ERROR",
          message: error.message || "Không thể mở khoá tạm tài khoản.",
        },
      },
      { status }
    );
  }
}
