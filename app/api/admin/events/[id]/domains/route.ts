import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { addEventDomain, listEventDomains } from "@/lib/saas/domains";

function getRequestOrigin(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
  const proto =
    request.headers.get("x-forwarded-proto") ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}`;
}

function getClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  return forwarded.split(",")[0]?.trim() || null;
}

/**
 * GET & POST /api/admin/events/[id]/domains (API #18)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const data = await listEventDomains(ctx.tenantId, id, getRequestOrigin(request));
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tải danh sách tên miền",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const body = await request.json().catch(() => ({}));
    const hostname = typeof body?.hostname === "string" ? body.hostname : "";
    const result = await addEventDomain(ctx.tenantId, id, ctx.userId, hostname, getClientIp(request));

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể thêm tên miền riêng",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
