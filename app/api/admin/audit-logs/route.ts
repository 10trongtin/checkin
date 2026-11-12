import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { listAuditLogs } from "@/lib/audit/log";

// GET /api/admin/audit-logs — Returns audit logs for tenant (§9.1, §10.6, §12.4)
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const searchParams = request.nextUrl.searchParams;
    const action = searchParams.get("action") || undefined;
    const entityType = searchParams.get("entityType") || undefined;
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : 50;

    const logs = await listAuditLogs({
      tenantId: ctx.role === "SUPER_ADMIN" ? undefined : ctx.tenantId,
      action,
      entityType,
      limit,
    });

    return NextResponse.json({ auditLogs: logs });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: error.message || "Không thể tải nhật ký hoạt động",
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}
