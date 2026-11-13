import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { removeEventDomain } from "@/lib/saas/domains";

function getClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  return forwarded.split(",")[0]?.trim() || null;
}

/**
 * DELETE /api/admin/events/[id]/domains/[domainId] (API #19)
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; domainId: string }> }
) {
  try {
    const { id, domainId } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    let replacementPrimary = request.nextUrl.searchParams.get("replacementPrimary");
    if (!replacementPrimary) {
      const body = await request.json().catch(() => null);
      if (body && typeof body.replacementPrimary === "string") {
        replacementPrimary = body.replacementPrimary;
      }
    }

    const result = await removeEventDomain(
      ctx.tenantId,
      id,
      domainId,
      ctx.userId,
      replacementPrimary,
      getClientIp(request)
    );

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể gỡ tên miền riêng",
          ...(error.candidates ? { candidates: error.candidates } : {}),
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
