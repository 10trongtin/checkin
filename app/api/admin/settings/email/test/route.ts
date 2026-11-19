import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { testSendEmail } from "@/lib/admin/email-settings";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #15: POST /api/admin/settings/email/test (§9.3, §10.5, C.6, C.11)
 * Strictly sends test email ONLY to the logged-in Admin's own email (E-09).
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    let body: { toEmail?: string; activateCustomOnSuccess?: boolean } = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const actorEmail = (ctx.email || "").trim().toLowerCase();
    const requestedTo = typeof body.toEmail === "string" ? body.toEmail.trim().toLowerCase() : "";

    if (requestedTo && requestedTo !== actorEmail) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "TEST_EMAIL_SELF_ONLY",
            message: `Chỉ được gửi Email kiểm tra tới chính địa chỉ đăng nhập của bạn (${actorEmail}).`,
          },
        },
        { status: 403 }
      );
    }

    const result = await testSendEmail(ctx.tenantId, actorEmail, null, {
      actorUserId: ctx.userId,
      actorEmail,
      sentBy: "ADMIN",
      ip: getClientIp(request),
      activateCustomOnSuccess: Boolean(body.activateCustomOnSuccess),
    });

    if (!result.success && result.statusCode && result.statusCode >= 400) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: result.errorCode || "EMAIL_TEST_REJECTED",
            message: result.message,
          },
        },
        { status: result.statusCode }
      );
    }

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
