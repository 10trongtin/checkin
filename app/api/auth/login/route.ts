import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSupabaseAuthClient, setAuthCookies } from "@/lib/auth/supabase";
import {
  checkUserLockoutByEmail,
  recordUserFailedLoginByEmail,
  clearUserFailedLogins,
} from "@/lib/auth/lockout";
import { createUserSession } from "@/lib/auth/sessions";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSaasEnabled } from "@/lib/saas/config";
import { recordLoginHistory } from "@/lib/super/compliance";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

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

    // 1. DB-backed brute-force lockout check (§12.3: 5 failed attempts -> 15 min lock)
    const lockCheck = await checkUserLockoutByEmail(email);
    if (lockCheck.locked) {
      await recordLoginHistory({ email, ip: clientIp, userAgent, success: false });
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
      await recordLoginHistory({ email, ip: clientIp, userAgent, success: false });
      const lockStatus = await recordUserFailedLoginByEmail(email);
      if (lockStatus.locked) {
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

    // 3b. Check tenant status when user belongs to a tenant (§17.8)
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

    const response = NextResponse.json(
      {
        user: {
          id: appUser.id,
          name: appUser.name,
          email: appUser.email,
          role: appUser.role,
          mustChangePassword: appUser.mustChangePassword,
          passwordChangedAt: appUser.passwordChangedAt,
        },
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
