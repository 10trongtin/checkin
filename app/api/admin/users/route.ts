import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { listTenantUsers, createTenantUser } from "@/lib/admin/users";

// GET /api/admin/users — Lists internal tenant users with invite/lock state (§11.1)
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const users = await listTenantUsers(ctx.tenantId);
    return NextResponse.json({ users });
  } catch (error: any) {
    const status = error.statusCode || 500;
    const code = error.code || "INTERNAL_ERROR";
    const message = error.message || "Không thể tải danh sách người dùng";
    return NextResponse.json({ error: message, code }, { status });
  }
}

// POST /api/admin/users — Creates user via 48h passwordless invite (§11.1, §17.9)
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json();
    const { name, email, phone, role, eventIds } = body;

    if (!name || !email || !role) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ tên, email và vai trò", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const created = await createTenantUser(ctx.tenantId, ctx.userId, {
      name,
      email,
      phone,
      role,
      eventIds,
    });

    return NextResponse.json(
      { user: created, inviteStatus: created.inviteStatus },
      { status: 201 }
    );
  } catch (error: any) {
    const status = error.statusCode || 500;
    const code = error.code || "INTERNAL_ERROR";
    const message = error.message || "Không thể tạo tài khoản người dùng";
    return NextResponse.json({ error: message, code }, { status });
  }
}
