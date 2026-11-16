import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  listTenantsWithStats,
  listSuperAlertUsers,
  createTenantWithAdmin,
  getAllowNewTenantCustomDomains,
  setAllowNewTenantCustomDomains,
} from "@/lib/super/tenants";
import { getSaasRootDomain, isSaasEnabled, getAdminHosts } from "@/lib/saas/config";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #21: GET, POST & PATCH /api/super/tenants (§9.3, §10.6, §17.8, §17.11)
 * Returns 404 when caller is not SUPER_ADMIN or SAAS_ENABLED != "true".
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const alertUsers = sp.get("alertUsers");

    if (alertUsers === "pending" || alertUsers === "locked") {
      const users = await listSuperAlertUsers(alertUsers);
      return NextResponse.json({ alertUsers, users });
    }

    const [result, allowNewTenantCustomDomains] = await Promise.all([
      listTenantsWithStats({
        search: sp.get("search") || undefined,
        plan: sp.get("plan") || undefined,
        status: sp.get("status") || undefined,
        createdThisMonth: sp.get("createdThisMonth") === "true",
        expiringSoon: sp.get("expiringSoon") === "true",
        sortBy:
          sp.get("sortBy") === "monthlyRegistrations" ? "monthlyRegistrations" : "createdAt",
        sortDir: sp.get("sortDir") === "asc" ? "asc" : "desc",
        page: sp.get("page") ? parseInt(sp.get("page")!, 10) : 1,
        pageSize: sp.get("pageSize") ? parseInt(sp.get("pageSize")!, 10) : 20,
      }),
      getAllowNewTenantCustomDomains(),
    ]);

    return NextResponse.json({
      tenants: result.items,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      summary: result.summary,
      config: {
        saasEnabled: isSaasEnabled(),
        rootDomain: getSaasRootDomain(),
        adminHosts: getAdminHosts(),
        allowNewTenantCustomDomains,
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
        planKey: body.planKey,
        planLimits: body.planLimits,
        featureFlags: body.featureFlags,
        contactName: body.contactName,
        contactPhone: body.contactPhone,
        contactEmail: body.contactEmail,
        address: body.address,
        notes: body.notes,
        registrationSource: body.registrationSource,
        planStartedAt: body.planStartedAt,
        planExpiresAt: body.planExpiresAt,
        allowCustomDomains: body.allowCustomDomains,
        maxCustomDomainsPerEvent: body.maxCustomDomainsPerEvent,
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

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (typeof body.allowNewTenantCustomDomains !== "boolean") {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Giá trị allowNewTenantCustomDomains phải là boolean",
          },
        },
        { status: 422 }
      );
    }

    const updated = await setAllowNewTenantCustomDomains(
      ctx.userId,
      body.allowNewTenantCustomDomains,
      getClientIp(request)
    );

    return NextResponse.json({
      config: { allowNewTenantCustomDomains: updated },
      message: "Cập nhật cấu hình tên miền mặc định thành công",
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Không thể cập nhật cấu hình",
        },
      },
      { status }
    );
  }
}
