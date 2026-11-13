import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getTenantOverview } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #22: GET /api/super/tenants/[id]/overview (§9.3, §10.6, §17.8)
 * Aggregated tenant telemetry only (no attendee PII), logged in audit_logs.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;

    const overview = await getTenantOverview(
      ctx.userId,
      id,
      getClientIp(request)
    );

    return NextResponse.json(overview);
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 && error.code === "NOT_FOUND"
            ? "Not Found"
            : error.message || "Không thể tải tổng quan tổ chức",
        },
      },
      { status }
    );
  }
}
