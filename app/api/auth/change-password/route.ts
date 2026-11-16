import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth/context";
import { clearAuthCookies, getSupabaseAuthClient } from "@/lib/auth/supabase";
import { validatePasswordStrengthAndLeak } from "@/lib/auth/password-policy";
import { clearUserFailedLogins, recordUserFailedLoginById } from "@/lib/auth/lockout";
import { updateSupabaseAuthPassword } from "@/lib/auth/emails";
import { revokeAllUserSessions } from "@/lib/auth/sessions";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #36: POST /api/auth/change-password (§11.2, §12.3)
 * Verifies currentPassword (5 consecutive failures -> 15m temporary lock),
 * updates password, keeps current session, and revokes all other sessions.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getSessionUser(request);
    const body = await request.json().catch(() => ({}));

    const currentPassword =
      typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";
    const newPasswordConfirm =
      typeof body?.newPasswordConfirm === "string" ? body.newPasswordConfirm : "";

    if (!currentPassword || !newPassword || !newPasswordConfirm) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.",
          },
        },
        { status: 422 }
      );
    }

    if (newPassword !== newPasswordConfirm) {
      return NextResponse.json(
        {
          error: {
            code: "PASSWORD_MISMATCH",
            message: "Hai lần nhập mật khẩu mới không khớp.",
          },
        },
        { status: 422 }
      );
    }

    if (newPassword === currentPassword) {
      return NextResponse.json(
        {
          error: {
            code: "PASSWORD_REUSED",
            message: "Mật khẩu mới không được trùng với mật khẩu hiện tại.",
          },
        },
        { status: 422 }
      );
    }

    const policy = await validatePasswordStrengthAndLeak(newPassword, {
      checkLeaked: process.env.NODE_ENV !== "test",
    });
    if (!policy.valid) {
      return NextResponse.json(
        {
          error: {
            code: "WEAK_PASSWORD",
            message:
              policy.reason ||
              "Mật khẩu mới phải tối thiểu 10 ký tự gồm chữ hoa, chữ thường và chữ số.",
          },
        },
        { status: 422 }
      );
    }

    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, ctx.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json(
        { error: { code: "USER_NOT_FOUND", message: "Không tìm thấy người dùng." } },
        { status: 404 }
      );
    }

    // Verify current password against Supabase Auth
    const supabase = getSupabaseAuthClient();
    const { data: verifyData, error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (verifyError || !verifyData?.user) {
      const lockStatus = await recordUserFailedLoginById(user.id);
      if (lockStatus.locked) {
        await revokeAllUserSessions(user.id, "BRUTE_FORCE_LOCKED");
        const lockedRes = NextResponse.json(
          {
            error: {
              code: "ACCOUNT_LOCKED",
              message:
                "Bạn đã nhập sai mật khẩu hiện tại quá số lần cho phép. Tài khoản tạm khoá 15 phút.",
            },
          },
          { status: 429 }
        );
        clearAuthCookies(lockedRes);
        return lockedRes;
      }

      return NextResponse.json(
        {
          error: {
            code: "WRONG_CURRENT_PASSWORD",
            message: "Mật khẩu hiện tại không đúng.",
          },
        },
        { status: 422 }
      );
    }

    const authUpdate = await updateSupabaseAuthPassword({
      authUserId: user.authUserId || verifyData.user.id,
      email: user.email,
      name: user.name,
      userId: user.id,
      newPassword,
    });

    if (!authUpdate.ok) {
      return NextResponse.json(
        {
          error: {
            code: "AUTH_SERVICE_UNAVAILABLE",
            message: authUpdate.errorMessage || "Không thể đổi mật khẩu lúc này.",
          },
        },
        { status: 503 }
      );
    }

    const nowIso = new Date().toISOString();
    await db
      .update(schema.users)
      .set({
        mustChangePassword: false,
        passwordChangedAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(schema.users.id, user.id));

    await clearUserFailedLogins(user.id);
    const revokedOthers = await revokeAllUserSessions(
      user.id,
      "PASSWORD_CHANGE",
      ctx.sessionId ?? undefined
    );

    await logAudit({
      tenantId: user.tenantId ?? null,
      actorUserId: user.id,
      action: "user.password.change",
      entityType: "user",
      entityId: user.id,
      detail: { revokedOtherSessions: revokedOthers },
      ip: getClientIp(request),
    });

    return NextResponse.json(
      {
        ok: true,
        revokedOtherSessions: revokedOthers,
        message: "Đổi mật khẩu thành công. Các thiết bị khác đã được đăng xuất.",
      },
      { status: 200 }
    );
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể đổi mật khẩu.",
        },
      },
      { status }
    );
  }
}
