import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSupabaseAuthClient, setAuthCookies } from "@/lib/auth/supabase";
import {
  isAccountLocked,
  recordFailedLogin,
  resetFailedLogins,
} from "@/lib/security/rate-limit";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSaasEnabled } from "@/lib/saas/config";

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

    // 1. Brute-force lockout check (§12.3: 5 failed attempts -> 15 min lock)
    const lockCheck = isAccountLocked(email);
    if (lockCheck.locked) {
      return NextResponse.json(
        {
          error: {
            code: "ACCOUNT_LOCKED",
            message:
              "Tài khoản tạm khoá 15 phút do nhập sai mật khẩu quá 5 lần. Vui lòng thử lại sau.",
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
      const lockStatus = recordFailedLogin(email);
      if (lockStatus.locked) {
        return NextResponse.json(
          {
            error: {
              code: "ACCOUNT_LOCKED",
              message:
                "Tài khoản tạm khoá 15 phút do nhập sai mật khẩu quá 5 lần.",
            },
          },
          { status: 429 }
        );
      }

      return NextResponse.json(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: `Email hoặc mật khẩu không đúng (còn ${lockStatus.attemptsLeft} lần thử).`,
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

    // 4. Link authUserId if needed & update lastLoginAt
    await db
      .update(schema.users)
      .set({
        authUserId: data.user.id,
        lastLoginAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.users.id, appUser.id));

    resetFailedLogins(email);

    await logAudit({
      tenantId: appUser.tenantId || null,
      actorUserId: appUser.id,
      action: "user.login",
      entityType: "user",
      entityId: appUser.id,
      ip: getClientIp(request),
    });

    const response = NextResponse.json(
      {
        user: {
          id: appUser.id,
          name: appUser.name,
          email: appUser.email,
          role: appUser.role,
        },
        saasEnabled: isSaasEnabled(),
      },
      { status: 200 }
    );

    setAuthCookies(
      response,
      data.session.access_token,
      data.session.refresh_token,
      data.session.expires_in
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
