import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { checkPersistentRateLimit } from "@/lib/security/db-rate-limit";
import { sendPasswordResetEmail } from "@/lib/auth/emails";

const GENERIC_SUCCESS_MESSAGE =
  "Nếu email này có tài khoản, link đặt lại mật khẩu đã được gửi.";

/**
 * API #35: POST /api/auth/forgot-password (§11.2, §12.3)
 * Public endpoint. Never reveals whether email exists; enforces 5/hr/email & 20/hr/IP.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const ip = getClientIp(request);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng nhập địa chỉ email hợp lệ.",
          },
        },
        { status: 422 }
      );
    }

    const ipLimit = await checkPersistentRateLimit(`forgot:ip:${ip}`, 20, 3600);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Bạn đã gửi quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau 1 giờ.",
          },
        },
        { status: 429 }
      );
    }

    const emailLimit = await checkPersistentRateLimit(`forgot:email:${email}`, 5, 3600);
    if (!emailLimit.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Email này đã nhận tối đa số lần yêu cầu trong 1 giờ. Vui lòng thử lại sau.",
          },
        },
        { status: 429 }
      );
    }

    const [user] = await db
      .select({
        id: schema.users.id,
        tenantId: schema.users.tenantId,
        name: schema.users.name,
        email: schema.users.email,
        isActive: schema.users.isActive,
        inviteState: schema.users.inviteState,
      })
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);

    await logAudit({
      tenantId: user?.tenantId ?? null,
      actorUserId: user?.id ?? null,
      action: "auth.forgot_password.request",
      entityType: "user",
      entityId: user?.id ?? null,
      detail: {
        email,
        eligible: Boolean(user && user.isActive && user.inviteState === "ACCEPTED"),
      },
      ip,
    });

    // Only active users who already accepted their initial invite may use forgot-password (§12.3)
    if (user && user.isActive && user.inviteState === "ACCEPTED") {
      await sendPasswordResetEmail({
        userId: user.id,
        name: user.name,
        email: user.email,
      });
    }

    return NextResponse.json({ message: GENERIC_SUCCESS_MESSAGE }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error?.message || "Không thể xử lý yêu cầu đặt lại mật khẩu.",
        },
      },
      { status: 500 }
    );
  }
}
