import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listAuditLogs } from "@/lib/audit/log";

/**
 * GET /api/super/audit-logs (§10.6, §17.8)
 * Global audit log view across tenants for SUPER_ADMIN only (returns 404 otherwise).
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);

    const searchParams = request.nextUrl.searchParams;
    const tenantId = searchParams.get("tenantId") || undefined;
    const actorUserId = searchParams.get("actorUserId") || undefined;
    const action = searchParams.get("action") || undefined;
    const entityType = searchParams.get("entityType") || undefined;
    const fromRaw = searchParams.get("from") || undefined;
    const toRaw = searchParams.get("to") || undefined;
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? Math.min(200, Math.max(1, parseInt(limitParam, 10) || 50)) : 80;

    const from = fromRaw ? `${fromRaw}T00:00:00+07:00` : undefined;
    const to = toRaw ? `${toRaw}T23:59:59+07:00` : undefined;

    const logs = await listAuditLogs({
      tenantId,
      actorUserId,
      action,
      entityType,
      from,
      to,
      limit,
    });

    return NextResponse.json({ auditLogs: logs });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Lỗi tải nhật ký hệ thống",
        },
      },
      { status }
    );
  }
}
