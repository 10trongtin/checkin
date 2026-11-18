import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { searchTenantPortal } from "@/lib/admin/search";
import { checkRateLimit } from "@/lib/security/rate-limit";

/**
 * GET /api/admin/search?q=... — Ctrl+K Global Search cô lập theo tenant (tối đa 8 kết quả, 30 req/phút) (§18.17, §28.2).
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST", "VIEWER"]);

    const rl = checkRateLimit(`search:admin:${ctx.userId}`, 30, 60);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Bạn tìm kiếm quá nhanh (tối đa 30 lần/phút). Vui lòng thử lại sau.",
          },
        },
        { status: 429 }
      );
    }

    const q = (request.nextUrl.searchParams.get("q") || "").trim();
    if (q.length < 3) {
      return NextResponse.json({ results: [], minLength: 3 });
    }

    const results = await searchTenantPortal(
      ctx.tenantId,
      ctx.userId,
      ctx.role,
      q
    );
    return NextResponse.json({ results });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thực hiện được tìm kiếm",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
