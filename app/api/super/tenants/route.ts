import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listTenantsWithStats, createTenantWithAdmin } from "@/lib/super/tenants";
import { getSaasRootDomain, isSaasEnabled, getAdminHosts } from "@/lib/saas/config";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #21: GET & POST /api/super/tenants (§9.3, §10.6, §17.8)
 * Returns 404 when caller is not SUPER_ADMIN or SAAS_ENABLED != "true".
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const tenants = await listTenantsWithStats();
    return NextResponse.json({
      tenants,
      total: tenants.length,
      config: {
        saasEnabled: isSaasEnabled(),
        rootDomain: getSaasRootDomain(),
        adminHosts: getAdminHosts(),
      },
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Lỗi hệ thống",
        },
      },
      { status }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();

    const created = await createTenantWithAdmin(
      ctx.userId,
      {
        name: body.name,
        slug: body.slug,
        plan: body.plan,
        planLimits: body.planLimits,
        adminName: body.adminName,
        adminEmail: body.adminEmail,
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
          message: status === 404 ? "Not Found" : error.message || "Không thể tạo tổ chức",
        },
      },
      { status }
    );
  }
}
