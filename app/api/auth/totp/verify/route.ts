import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth/context";
import { decryptSecret } from "@/lib/crypto/encryption";
import { verifyTotpToken } from "@/lib/auth/totp";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #50: POST /api/auth/totp/verify (§28.4)
 * Verifies the 6-digit TOTP code from Authenticator app and activates 2FA.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    const body = await request.json();
    const code = typeof body.code === "string" ? body.code.trim() : "";

    const [user] = await db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        tenantId: schema.users.tenantId,
        totpSecret: schema.users.totpSecret,
      })
      .from(schema.users)
      .where(eq(schema.users.id, session.userId))
      .limit(1);

    if (!user || !user.totpSecret) {
      return NextResponse.json(
        {
          error: {
            code: "TOTP_NOT_CONFIGURED",
            message: "Bạn chưa khởi tạo mã 2FA. Vui lòng bấm Bật 2FA trước.",
          },
        },
        { status: 422 }
      );
    }

    const secret = decryptSecret(user.totpSecret);
    if (!verifyTotpToken(secret, code)) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_TOTP_CODE",
            message: "Mã xác thực 6 số không đúng hoặc đã hết hạn.",
          },
        },
        { status: 422 }
      );
    }

    await db
      .update(schema.users)
      .set({
        totpEnabled: true,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.users.id, user.id));

    await logAudit({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: "auth.totp.enabled",
      entityType: "user",
      entityId: user.id,
      detail: { email: user.email },
      ip: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      totpEnabled: true,
      message: "Đã bật xác thực 2 lớp (2FA) thành công.",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xác minh 2FA",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
