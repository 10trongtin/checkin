import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { updateTenant } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #21: PATCH /api/super/tenants/[id] (§9.3, §10.6, §17.8, §17.9, §17.11)
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json();

    const updated = await updateTenant(
      ctx.userId,
      id,
      {
        name: body.name,
        slug: body.slug,
        contactName: body.contactName,
        contactPhone: body.contactPhone,
        contactEmail: body.contactEmail,
        address: body.address,
        notes: body.notes,
        planStartedAt: body.planStartedAt,
        planExpiresAt: body.planExpiresAt,
        allowCustomDomains: body.allowCustomDomains,
        maxCustomDomainsPerEvent: body.maxCustomDomainsPerEvent,
        status: body.status,
        suspendedReason: body.suspendedReason,
        plan: body.plan,
        planKey: body.planKey,
        planLimits: body.planLimits,
        featureFlags: body.featureFlags,
      },
      getClientIp(request)
    );

    return NextResponse.json({ tenant: updated });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message:
            status === 404 && error.code === "NOT_FOUND"
              ? "Not Found"
              : error.message || "Không thể cập nhật tổ chức",
        },
      },
      { status }
    );
  }
}
