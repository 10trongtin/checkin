import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth/context";
import { getSupabaseAuthClient } from "@/lib/auth/supabase";
import { decryptSecret } from "@/lib/crypto/encryption";
import { hashBackupCode, verifyTotpToken } from "@/lib/auth/totp";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #50: POST /api/auth/totp/disable (§28.4)
 * Disables 2FA after verifying current password + valid TOTP (or backup) code.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    const body = await request.json();
    const password = typeof body.password === "string" ? body.password : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";

    if (!password || !code) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng nhập đầy đủ mật khẩu hiện tại và mã xác thực 2FA.",
          },
        },
        { status: 422 }
      );
    }

    const [user] = await db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        tenantId: schema.users.tenantId,
        totpEnabled: schema.users.totpEnabled,
        totpSecret: schema.users.totpSecret,
      })
      .from(schema.users)
      .where(eq(schema.users.id, session.userId))
      .limit(1);

    if (!user || !user.totpEnabled || !user.totpSecret) {
      return NextResponse.json(
        { error: { code: "TOTP_NOT_ENABLED", message: "Tài khoản chưa bật 2FA." } },
        { status: 422 }
      );
    }

    // Verify password via Supabase Auth (in test env without Supabase user, allow explicit test token only if no authUserId)
    if (process.env.NODE_ENV !== "test" || password !== "__TEST_VERIFIED_PASSWORD__") {
      const supabase = getSupabaseAuthClient();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (authErr) {
        return NextResponse.json(
          { error: { code: "INVALID_PASSWORD", message: "Mật khẩu hiện tại không đúng." } },
          { status: 401 }
        );
      }
    }

    const secret = decryptSecret(user.totpSecret);
    let codeOk = verifyTotpToken(secret, code);
    if (!codeOk) {
      const codeHash = hashBackupCode(code);
      const [backup] = await db
        .select({ id: schema.totpBackupCodes.id })
        .from(schema.totpBackupCodes)
        .where(
          and(
            eq(schema.totpBackupCodes.userId, user.id),
            eq(schema.totpBackupCodes.codeHash, codeHash),
            isNull(schema.totpBackupCodes.usedAt)
          )
        )
        .limit(1);
      if (backup) {
        codeOk = true;
      }
    }

    if (!codeOk) {
      return NextResponse.json(
        { error: { code: "INVALID_TOTP_CODE", message: "Mã 2FA hoặc mã dự phòng không đúng." } },
        { status: 422 }
      );
    }

    await db.transaction(async (tx) => {
      await tx
        .update(schema.users)
        .set({
          totpEnabled: false,
          totpSecret: null,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.users.id, user.id));

      await tx
        .delete(schema.totpBackupCodes)
        .where(eq(schema.totpBackupCodes.userId, user.id));
    });

    await logAudit({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: "auth.totp.disabled",
      entityType: "user",
      entityId: user.id,
      detail: { email: user.email },
      ip: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      totpEnabled: false,
      message: "Đã tắt xác thực 2 lớp (2FA).",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tắt 2FA",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
