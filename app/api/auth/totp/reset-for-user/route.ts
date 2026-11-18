import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSuperAdminContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

/**
 * API #50: POST /api/auth/totp/reset-for-user (§28.4)
 * Super Admin only: resets 2FA for another user (e.g. lost phone) with mandatory reason + audit log.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const targetUserId = typeof body.userId === "string" ? body.userId.trim() : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (!targetUserId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu userId cần đặt lại 2FA" } },
        { status: 422 }
      );
    }
    if (reason.length < 3) {
      return NextResponse.json(
        {
          error: {
            code: "REASON_REQUIRED",
            message: "Vui lòng nhập lý do đặt lại 2FA (tối thiểu 3 ký tự).",
          },
        },
        { status: 422 }
      );
    }

    const [target] = await db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        tenantId: schema.users.tenantId,
        role: schema.users.role,
      })
      .from(schema.users)
      .where(eq(schema.users.id, targetUserId))
      .limit(1);

    if (!target) {
      return NextResponse.json(
        { error: { code: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản" } },
        { status: 404 }
      );
    }

    const nowIso = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(schema.users)
        .set({
          totpEnabled: false,
          totpSecret: null,
          updatedAt: nowIso,
        })
        .where(eq(schema.users.id, target.id));

      await tx
        .delete(schema.totpBackupCodes)
        .where(eq(schema.totpBackupCodes.userId, target.id));

      await tx
        .update(schema.userSessions)
        .set({
          revokedAt: nowIso,
          revokeReason: "TOTP_RESET_BY_SUPER_ADMIN",
        })
        .where(
          and(
            eq(schema.userSessions.userId, target.id),
            isNull(schema.userSessions.revokedAt)
          )
        );
    });

    await logAudit({
      tenantId: target.tenantId,
      actorUserId: ctx.userId,
      action: "auth.totp.reset_by_super_admin",
      entityType: "user",
      entityId: target.id,
      detail: {
        targetEmail: target.email,
        targetRole: target.role,
        reason,
      },
      ip: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      userId: target.id,
      message: `Đã đặt lại 2FA cho ${target.email}. Người dùng sẽ phải thiết lập lại 2FA khi đăng nhập.`,
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi đặt lại 2FA");
  }
}
