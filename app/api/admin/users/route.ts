import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { listTenantUsers, createTenantUser } from "@/lib/admin/users";

// GET /api/admin/users — Lists internal tenant users (§11)
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const users = await listTenantUsers(ctx.tenantId);
    return NextResponse.json({ users });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: error.message || "Không thể tải danh sách người dùng",
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}

// POST /api/admin/users — Creates an internal tenant user (§11, §17.9)
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json();
    const { name, email, role, eventIds } = body;

    if (!name || !email || !role) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ tên, email và vai trò", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const newUser = await createTenantUser(ctx.tenantId, ctx.userId, {
      name,
      email,
      role,
      eventIds,
    });

    return NextResponse.json({ user: newUser }, { status: 201 });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: error.message || "Không thể tạo tài khoản người dùng",
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}
