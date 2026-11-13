import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { setPrimaryEventDomain } from "@/lib/saas/domains";

function getClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  return forwarded.split(",")[0]?.trim() || null;
}

/**
 * POST /api/admin/events/[id]/domains/[domainId]/set-primary (API #19)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; domainId: string }> }
) {
  try {
    const { id, domainId } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const result = await setPrimaryEventDomain(
      ctx.tenantId,
      id,
      domainId,
      ctx.userId,
      getClientIp(request)
    );
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể đặt làm tên miền chính",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
