import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, isNull } from "drizzle-orm";
import { getSupabaseAuthClient, setAuthCookies } from "@/lib/auth/supabase";
import {
  checkUserLockoutByEmail,
  recordUserFailedLoginByEmail,
  clearUserFailedLogins,
} from "@/lib/auth/lockout";
import { createUserSession } from "@/lib/auth/sessions";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import {
  checkPersistentRateLimit,
  peekPersistentRateLimit,
} from "@/lib/security/db-rate-limit";
import { isSaasEnabled } from "@/lib/saas/config";
import { recordLoginHistory } from "@/lib/super/compliance";
import { isSystemLockdownEnabled } from "@/lib/super/system-settings";
import { decryptSecret } from "@/lib/crypto/encryption";
import {
  getSuperAdmin2faStatus,
  hashBackupCode,
  verifyTotpToken,
} from "@/lib/auth/totp";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const totpCode = typeof body.totpCode === "string" ? body.totpCode.trim() : "";

    if (!email || !password) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng nhập đầy đủ email và mật khẩu",
          },
        },
        { status: 422 }
      );
    }

    const clientIp = getClientIp(request);
    const userAgent = request.headers.get("user-agent");
    const ipFailKey = `login:fail:ip:${clientIp}`;

    // 0. DB-backed IP brute-force limit (§12.3 v3: max 20 failed logins / 1 hour / 1 IP -> 429)
    const ipPeek = await peekPersistentRateLimit(ipFailKey, 20);
    if (!ipPeek.allowed) {
      await recordLoginHistory({ email, ip: clientIp, userAgent, success: false });
      await logAudit({
        tenantId: null,
        actorUserId: null,
        action: "auth.login.ip_rate_limited",
        entityType: "auth",
        entityId: null,
        detail: { ip: clientIp, count: ipPeek.count ?? 20 },
        ip: clientIp,
      });
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message:
              "Địa chỉ mạng này đã đăng nhập sai quá 20 lần trong 1 giờ. Vui lòng thử lại sau 1 giờ.",
          },
        },
        { status: 429 }
      );
    }

    // 1. DB-backed per-account brute-force lockout check (§12.3: 5 failed attempts -> 15 min lock)
    const lockCheck = await checkUserLockoutByEmail(email);
    if (lockCheck.locked) {
      await recordLoginHistory({
        userId: lockCheck.userId,
        email,
        ip: clientIp,
        userAgent,
        success: false,
      });
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_LOCKED",
            message: "Tài khoản tạm khoá, thử lại sau 15 phút hoặc liên hệ Admin.",
          },
        },
        { status: 429 }
      );
    }

    // 2. Authenticate via Supabase Auth
    const supabase = getSupabaseAuthClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session || !data.user) {
      const ipFailRes = await checkPersistentRateLimit(ipFailKey, 20, 3600);
      await recordLoginHistory({ email, ip: clientIp, userAgent, success: false });
      const lockStatus = await recordUserFailedLoginByEmail(email);

      if (!ipFailRes.allowed) {
        return NextResponse.json(
          {
            error: {
              code: "RATE_LIMITED",
              message:
                "Địa chỉ mạng này đã đăng nhập sai quá 20 lần trong 1 giờ. Vui lòng thử lại sau 1 giờ.",
            },
          },
          { status: 429 }
        );
      }

      if (lockStatus.locked) {
        await logAudit({
          tenantId: null,
          actorUserId: lockCheck.userId ?? null,
          action: "auth.login.locked",
          entityType: "user",
          entityId: lockCheck.userId ?? null,
          detail: { email, lockedUntilAt: lockStatus.lockedUntilAt },
          ip: clientIp,
        });
        return NextResponse.json(
          {
            error: {
              code: "ACCOUNT_LOCKED",
              message: "Tài khoản tạm khoá, thử lại sau 15 phút hoặc liên hệ Admin.",
            },
          },
          { status: 429 }
        );
      }

      await logAudit({
        tenantId: null,
        actorUserId: lockCheck.userId ?? null,
        action: "auth.login.failed",
        entityType: "user",
        entityId: lockCheck.userId ?? null,
        detail: { email },
        ip: clientIp,
      });

      return NextResponse.json(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email hoặc mật khẩu không đúng.",
          },
        },
        { status: 401 }
      );
    }

    // 3. Verify email confirmation status before granting access (§11, §13, T8)
    if (!data.user.email_confirmed_at) {
      return NextResponse.json(
        {
          error: {
            code: "EMAIL_NOT_CONFIRMED",
            message: "Email tài khoản chưa được xác thực trong hệ thống xác thực.",
          },
        },
        { status: 403 }
      );
    }

    // 4. Look up internal user record and verify active status
    let userRows = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.authUserId, data.user.id))
      .limit(1);

    if (userRows.length === 0) {
      userRows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, email))
        .limit(1);
    }

    if (userRows.length === 0) {
      return NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Tài khoản chưa được cấp quyền truy cập hệ thống.",
          },
        },
        { status: 403 }
      );
    }

    const appUser = userRows[0];
    if (!appUser.isActive) {
      await recordLoginHistory({
        userId: appUser.id,
        tenantId: appUser.role === "SUPER_ADMIN" ? null : appUser.tenantId || null,
        ip: clientIp,
        userAgent,
        success: false,
      });
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_DISABLED",
            message: "Tài khoản của bạn đã bị tạm khoá.",
          },
        },
        { status: 403 }
      );
    }

    if (appUser.inviteState !== "ACCEPTED") {
      await recordLoginHistory({
        userId: appUser.id,
        tenantId: appUser.role === "SUPER_ADMIN" ? null : appUser.tenantId || null,
        ip: clientIp,
        userAgent,
        success: false,
      });
      return NextResponse.json(
        {
          error: {
            code: "INVITE_NOT_ACCEPTED",
            message: "Tài khoản chưa hoàn tất đặt mật khẩu từ lời mời.",
          },
        },
        { status: 403 }
      );
    }

    // 3b. System lockdown check (§28.6) & tenant status (§17.8)
    const lockdownActive = await isSystemLockdownEnabled();
    if (lockdownActive && appUser.role !== "SUPER_ADMIN") {
      await recordLoginHistory({
        userId: appUser.id,
        tenantId: appUser.tenantId || null,
        ip: clientIp,
        userAgent,
        success: false,
      });
      return NextResponse.json(
        {
          error: {
            code: "SYSTEM_LOCKDOWN",
            message:
              "Hệ thống đang tạm khoá khẩn cấp để bảo trì an toàn. Vui lòng thử lại sau.",
          },
        },
        { status: 503 }
      );
    }

    // 3c. TOTP 2FA verification (§28.4)
    if (appUser.totpEnabled && appUser.totpSecret) {
      if (!totpCode) {
        return NextResponse.json(
          {
            requiresTotp: true,
            message: "Vui lòng nhập mã xác thực 2 lớp (6 số) hoặc mã dự phòng.",
          },
          { status: 200 }
        );
      }

      const secret = decryptSecret(appUser.totpSecret);
      let totpOk = verifyTotpToken(secret, totpCode);
      let usedBackupId: string | null = null;

      if (!totpOk) {
        const bHash = hashBackupCode(totpCode);
        const [backupRow] = await db
          .select({ id: schema.totpBackupCodes.id })
          .from(schema.totpBackupCodes)
          .where(
            and(
              eq(schema.totpBackupCodes.userId, appUser.id),
              eq(schema.totpBackupCodes.codeHash, bHash),
              isNull(schema.totpBackupCodes.usedAt)
            )
          )
          .limit(1);

        if (backupRow) {
          totpOk = true;
          usedBackupId = backupRow.id;
        }
      }

      if (!totpOk) {
        await recordLoginHistory({
          userId: appUser.id,
          tenantId: appUser.role === "SUPER_ADMIN" ? null : appUser.tenantId || null,
          ip: clientIp,
          userAgent,
          success: false,
        });
        const lockStatus = await recordUserFailedLoginByEmail(email);
        if (lockStatus.locked) {
          return NextResponse.json(
            {
              error: {
                code: "ACCOUNT_LOCKED",
                message: "Nhập sai mã 2FA quá 5 lần. Tài khoản tạm khoá 15 phút.",
              },
            },
            { status: 429 }
          );
        }
        return NextResponse.json(
          {
            error: {
              code: "INVALID_TOTP_CODE",
              message: "Mã xác thực 2 lớp (6 số) hoặc mã dự phòng không đúng.",
            },
          },
          { status: 401 }
        );
      }

      if (usedBackupId) {
        await db
          .update(schema.totpBackupCodes)
          .set({ usedAt: new Date().toISOString() })
          .where(eq(schema.totpBackupCodes.id, usedBackupId));
      }
    } else if (lockdownActive && appUser.role === "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error: {
            code: "TOTP_REQUIRED_FOR_LOCKDOWN",
            message:
              "Hệ thống đang ở chế độ khoá khẩn cấp — Super Admin bắt buộc phải có 2FA để đăng nhập.",
          },
        },
        { status: 403 }
      );
    }

    // 3d. Check tenant status when user belongs to a tenant (§17.8)
    if (appUser.role !== "SUPER_ADMIN") {
      if (!appUser.tenantId) {
        return NextResponse.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "Tài khoản chưa được gắn tổ chức hợp lệ.",
            },
          },
          { status: 403 }
        );
      }

      const [tenant] = await db
        .select({ status: schema.tenants.status })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, appUser.tenantId))
        .limit(1);

      if (!tenant || tenant.status === "SUSPENDED") {
        await recordLoginHistory({
          userId: appUser.id,
          tenantId: appUser.tenantId,
          ip: clientIp,
          userAgent,
          success: false,
        });
        return NextResponse.json(
          {
            error: {
              code: "TENANT_SUSPENDED",
              message: "Tổ chức của bạn hiện đang tạm dừng hoạt động.",
            },
          },
          { status: 403 }
        );
      }
    }

    // 4. Link authUserId if needed, update lastLoginAt & reset brute-force counters (§12.3)
    const nowIso = new Date().toISOString();
    await db
      .update(schema.users)
      .set({
        authUserId: data.user.id,
        lastLoginAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(schema.users.id, appUser.id));

    await clearUserFailedLogins(appUser.id);

    const createdSession = await createUserSession({
      userId: appUser.id,
      tenantId: appUser.role === "SUPER_ADMIN" ? null : appUser.tenantId || null,
      userAgent,
      ip: clientIp,
    });

    await recordLoginHistory({
      userId: appUser.id,
      tenantId: appUser.role === "SUPER_ADMIN" ? null : appUser.tenantId || null,
      ip: clientIp,
      userAgent,
      success: true,
    });

    await logAudit({
      tenantId: appUser.tenantId || null,
      actorUserId: appUser.id,
      action: "user.login",
      entityType: "user",
      entityId: appUser.id,
      ip: clientIp,
    });

    const totpStatus =
      appUser.role === "SUPER_ADMIN"
        ? getSuperAdmin2faStatus(appUser.createdAt, Boolean(appUser.totpEnabled))
        : {
            totpEnabled: Boolean(appUser.totpEnabled),
            requiresSetupImmediately: false,
            inGracePeriod: false,
            graceEndsAt: null,
          };

    const response = NextResponse.json(
      {
        user: {
          id: appUser.id,
          name: appUser.name,
          email: appUser.email,
          role: appUser.role,
          mustChangePassword: appUser.mustChangePassword,
          passwordChangedAt: appUser.passwordChangedAt,
          totpEnabled: Boolean(appUser.totpEnabled),
        },
        totpStatus,
        saasEnabled: isSaasEnabled(),
      },
      { status: 200 }
    );

    setAuthCookies(
      response,
      data.session.access_token,
      data.session.refresh_token,
      data.session.expires_in,
      {
        sessionId: createdSession.id,
        sessionMaxAgeSeconds: createdSession.maxAgeSeconds,
      }
    );

    return response;
  } catch (err: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: err.message || "Lỗi đăng nhập hệ thống",
        },
      },
      { status: 500 }
    );
  }
}
