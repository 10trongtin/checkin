import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { testSendEmail } from "@/lib/admin/email-settings";

/**
 * API #15: POST /api/admin/settings/email/test (§9.3, §10.5)
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json();
    const toEmail = body.toEmail || ctx.email;

    const result = await testSendEmail(ctx.tenantId, toEmail);

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi kiểm tra gửi email",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
