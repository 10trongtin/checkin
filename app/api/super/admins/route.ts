import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { createSuperAdmin, listSuperAdmins } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #34: GET & POST /api/super/admins (§10.6, §11)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const admins = await listSuperAdmins();
    return NextResponse.json({ admins });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Không thể tải danh sách Super Admin",
        },
      },
      { status }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const created = await createSuperAdmin(
      ctx.userId,
      {
        name: body.name,
        email: body.email,
        phone: body.phone,
      },
      getClientIp(request)
    );
    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Không thể tạo Super Admin",
        },
      },
      { status }
    );
  }
}
