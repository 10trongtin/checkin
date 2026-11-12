import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { updateTenantUser, deleteTenantUser } from "@/lib/admin/users";

// PATCH /api/admin/users/[id] — Updates user with last-admin guard (§11)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;
    const body = await request.json();
    const { name, role, isActive, eventIds } = body;

    const updatedUser = await updateTenantUser(ctx.tenantId, ctx.userId, targetUserId, {
      name,
      role,
      isActive,
      eventIds,
    });

    return NextResponse.json({ user: updatedUser });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: error.message || "Không thể cập nhật người dùng",
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}

// DELETE /api/admin/users/[id] — Deletes user with last-admin guard (§11)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const { id: targetUserId } = await params;

    const result = await deleteTenantUser(ctx.tenantId, ctx.userId, targetUserId);
    return NextResponse.json(result);
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: error.message || "Không thể xoá người dùng",
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}
