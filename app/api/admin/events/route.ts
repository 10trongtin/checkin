import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { listAdminEvents, createAdminEvent } from "@/lib/admin/events";
import { getTenantPlanUsageSummary } from "@/lib/saas/limits";

/**
 * API #9: GET /api/admin/events & POST /api/admin/events (§9.3, §10.3)
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || undefined;
    const status = searchParams.get("status") || undefined;

    const [events, planUsage] = await Promise.all([
      listAdminEvents(ctx.tenantId, { search, status }),
      getTenantPlanUsageSummary(ctx.tenantId),
    ]);
    return NextResponse.json({ events, total: events.length, planUsage });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy danh sách sự kiện",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json();
    if (!body.name || !body.startsAt || !body.endsAt || !body.location) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Tên sự kiện, thời gian bắt đầu, kết thúc và địa điểm là bắt buộc",
          },
        },
        { status: 422 }
      );
    }

    const event = await createAdminEvent(ctx.tenantId, ctx.userId, body);
    return NextResponse.json({ event }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tạo sự kiện mới",
          ...(error.suggestion ? { suggestion: error.suggestion } : {}),
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
