import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { getTenantUserDetail, updateTenantUser } from "@/lib/admin/users";

// GET /api/admin/users/[id] — Full user detail, audit logs & active sessions count (§11.1)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;
    const detail = await getTenantUserDetail(ctx.tenantId, targetUserId);
    return NextResponse.json(detail);
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_ERROR",
          message: error.message || "Không thể tải chi tiết người dùng",
        },
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}

// PATCH /api/admin/users/[id] — Updates user with self-lock & 422 LAST_TENANT_ADMIN guard (§11.1)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;
    const body = await request.json();
    const { name, phone, email, role, isActive, eventIds } = body;

    const updatedUser = await updateTenantUser(ctx.tenantId, ctx.userId, targetUserId, {
      name,
      phone,
      email,
      role,
      isActive,
      eventIds,
    });

    return NextResponse.json({ user: updatedUser });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_ERROR",
          message: error.message || "Không thể cập nhật người dùng",
        },
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}

// DELETE /api/admin/users/[id] — Phase 1 forbids hard-deleting users; use lock instead (§11.1)
export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    return NextResponse.json(
      {
        error: {
          code: "USER_HARD_DELETE_DISABLED",
          message: "Phase 1 không cho phép xoá cứng tài khoản. Vui lòng dùng thao tác khoá tài khoản.",
        },
        code: "USER_HARD_DELETE_DISABLED",
      },
      { status: 405 }
    );
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_ERROR",
          message: error.message || "Không thể xoá người dùng",
        },
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}
