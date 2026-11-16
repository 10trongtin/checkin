import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { validatePasswordStrengthAndLeak } from "@/lib/auth/password-policy";
import { hashAuthToken, verifyAndConsumeAuthToken } from "@/lib/auth/tokens";
import { updateSupabaseAuthPassword } from "@/lib/auth/emails";
import { revokeAllUserSessions } from "@/lib/auth/sessions";

/**
 * Checks token validity without consuming it so UI can warn immediately on expired/used links.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token")?.trim() || "";
  if (!token) {
    return NextResponse.json({ valid: false }, { status: 200 });
  }

  const tokenHash = hashAuthToken(token);
  const nowIso = new Date().toISOString();
  const [row] = await db
    .select({
      purpose: schema.authTokens.purpose,
    })
    .from(schema.authTokens)
    .where(
      and(
        eq(schema.authTokens.tokenHash, tokenHash),
        inArray(schema.authTokens.purpose, ["INVITE", "PASSWORD_RESET"]),
        isNull(schema.authTokens.usedAt),
        isNull(schema.authTokens.revokedAt),
        gt(schema.authTokens.expiresAt, nowIso)
      )
    )
    .limit(1);

  if (!row) {
    return NextResponse.json({ valid: false }, { status: 200 });
  }

  return NextResponse.json(
    {
      valid: true,
      mode: row.purpose === "INVITE" ? "invite" : "reset",
    },
    { status: 200 }
  );
}

/**
 * API #35: POST /api/auth/reset-password (§11.1, §11.2, §12.3)
 * Consumes single-use INVITE (48h) or PASSWORD_RESET (1h) token, sets new password,
 * and revokes all existing sessions.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    const mode = body?.mode === "invite" ? "invite" : body?.mode === "reset" ? "reset" : undefined;

    if (!token || !newPassword) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng nhập đầy đủ mã xác thực và mật khẩu mới.",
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

    const allowedPurposes: Array<"INVITE" | "PASSWORD_RESET"> =
      mode === "invite"
        ? ["INVITE"]
        : mode === "reset"
          ? ["PASSWORD_RESET"]
          : ["INVITE", "PASSWORD_RESET"];

    const tokenHash = hashAuthToken(token);
    const nowIso = new Date().toISOString();

    // Pre-check token existence without consuming yet in case Supabase Auth update fails
    const [existingToken] = await db
      .select({
        id: schema.authTokens.id,
        userId: schema.authTokens.userId,
        purpose: schema.authTokens.purpose,
      })
      .from(schema.authTokens)
      .where(
        and(
          eq(schema.authTokens.tokenHash, tokenHash),
          inArray(schema.authTokens.purpose, allowedPurposes),
          isNull(schema.authTokens.usedAt),
          isNull(schema.authTokens.revokedAt),
          gt(schema.authTokens.expiresAt, nowIso)
        )
      )
      .limit(1);

    if (!existingToken) {
      return NextResponse.json(
        {
          error: {
            code: "RESET_TOKEN_INVALID",
            message: "Link đã hết hạn hoặc đã được sử dụng, hãy yêu cầu link mới.",
          },
        },
        { status: 422 }
      );
    }

    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, existingToken.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json(
        {
          error: {
            code: "RESET_TOKEN_INVALID",
            message: "Tài khoản liên kết với mã này không tồn tại.",
          },
        },
        { status: 422 }
      );
    }

    if (existingToken.purpose === "PASSWORD_RESET" && (!user.isActive || user.inviteState !== "ACCEPTED")) {
      return NextResponse.json(
        {
          error: {
            code: "RESET_TOKEN_INVALID",
            message: "Tài khoản hiện đang bị khoá hoặc chưa kích hoạt.",
          },
        },
        { status: 422 }
      );
    }

    const authUpdate = await updateSupabaseAuthPassword({
      authUserId: user.authUserId,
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
            message: authUpdate.errorMessage || "Không thể cập nhật mật khẩu lúc này.",
          },
        },
        { status: 503 }
      );
    }

    const consumed = await verifyAndConsumeAuthToken(
      token,
      existingToken.purpose as "INVITE" | "PASSWORD_RESET"
    );
    if (!consumed) {
      return NextResponse.json(
        {
          error: {
            code: "RESET_TOKEN_INVALID",
            message: "Link đã hết hạn hoặc đã được sử dụng, hãy yêu cầu link mới.",
          },
        },
        { status: 422 }
      );
    }

    const updateFields: Record<string, any> = {
      mustChangePassword: false,
      passwordChangedAt: nowIso,
      failedLoginCount: 0,
      lockedUntilAt: null,
      updatedAt: nowIso,
    };
    if (authUpdate.authUserId && authUpdate.authUserId !== user.authUserId) {
      updateFields.authUserId = authUpdate.authUserId;
    }
    if (consumed.purpose === "INVITE") {
      updateFields.inviteState = "ACCEPTED";
      updateFields.inviteExpiresAt = null;
      updateFields.isActive = true;
    }

    await db
      .update(schema.users)
      .set(updateFields)
      .where(eq(schema.users.id, user.id));

    await revokeAllUserSessions(
      user.id,
      consumed.purpose === "INVITE" ? "INVITE_ACCEPTED" : "PASSWORD_RESET"
    );

    await logAudit({
      tenantId: user.tenantId ?? null,
      actorUserId: user.id,
      action: consumed.purpose === "INVITE" ? "user.invite.accept" : "user.password.reset.self",
      entityType: "user",
      entityId: user.id,
      detail: { purpose: consumed.purpose },
      ip: getClientIp(request),
    });

    return NextResponse.json(
      {
        ok: true,
        mode: consumed.purpose === "INVITE" ? "invite" : "reset",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error?.message || "Không thể đặt lại mật khẩu.",
        },
      },
      { status: 500 }
    );
  }
}
