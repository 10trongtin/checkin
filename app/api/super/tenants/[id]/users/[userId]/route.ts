import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getSuperTenantUserDetail, superHandleTenantUserAction } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * Super Admin drilldown & lifecycle actions for a user inside a tenant (§10.6, §11.1).
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id: tenantId, userId } = await context.params;
    const detail = await getSuperTenantUserDetail(
      ctx.userId,
      tenantId,
      userId,
      getClientIp(request)
    );
    return NextResponse.json(detail);
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message:
            status === 404 && error.code === "NOT_FOUND"
              ? "Not Found"
              : error.message || "Không thể tải chi tiết người dùng",
        },
      },
      { status }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id: tenantId, userId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const action = body?.action;

    if (!["resend-invite", "reset-password", "unlock", "lock", "activate"].includes(action)) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Thao tác không hợp lệ.",
          },
        },
        { status: 422 }
      );
    }

    const result = await superHandleTenantUserAction(ctx.userId, tenantId, userId, action);
    return NextResponse.json({ ok: true, result });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message:
            status === 404 && error.code === "NOT_FOUND"
              ? "Not Found"
              : error.message || "Không thể xử lý tài khoản",
        },
      },
      { status }
    );
  }
}
