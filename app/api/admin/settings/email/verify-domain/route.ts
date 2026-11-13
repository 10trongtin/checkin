import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { verifyDomainSenderEmailDns } from "@/lib/admin/email-settings";

/**
 * POST /api/admin/settings/email/verify-domain (§10.6, §17.9, §18.7)
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json().catch(() => ({}));
    const eventDomainId = typeof body?.eventDomainId === "string" ? body.eventDomainId : "";
    if (!eventDomainId) {
      return NextResponse.json(
        { error: { code: "EVENT_DOMAIN_REQUIRED", message: "Vui lòng chọn tên miền cần kiểm tra" } },
        { status: 422 }
      );
    }

    const result = await verifyDomainSenderEmailDns(ctx.tenantId, eventDomainId);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi kiểm tra cấu hình DNS gửi email",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
