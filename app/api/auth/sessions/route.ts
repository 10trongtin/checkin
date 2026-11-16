import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/context";
import {
  listUserActiveSessions,
  revokeAllUserSessions,
  revokeSessionById,
} from "@/lib/auth/sessions";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { clearAuthCookies } from "@/lib/auth/supabase";

/**
 * API #36: GET & DELETE /api/auth/sessions (§11.2, §12.3)
 * Lists and revokes ONLY the currently authenticated user's own sessions.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getSessionUser(request);
    const requestedUserId = request.nextUrl.searchParams.get("userId");
    if (requestedUserId && requestedUserId !== ctx.userId) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Không tìm thấy người dùng." } },
        { status: 404 }
      );
    }

    const sessions = await listUserActiveSessions(ctx.userId, ctx.sessionId);
    return NextResponse.json(
      {
        sessions,
        currentSessionId: ctx.sessionId ?? null,
      },
      { status: 200 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "UNAUTHORIZED",
          message: error.message || "Chưa đăng nhập",
        },
      },
      { status: error.statusCode || 401 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getSessionUser(request);
    const body = await request.json().catch(() => ({}));
    const queryUserId = request.nextUrl.searchParams.get("userId") || body?.userId;

    if (queryUserId && queryUserId !== ctx.userId) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Không tìm thấy người dùng." } },
        { status: 404 }
      );
    }

    const targetSessionId =
      request.nextUrl.searchParams.get("sessionId") ||
      (typeof body?.sessionId === "string" ? body.sessionId.trim() : "");
    const allDevices =
      request.nextUrl.searchParams.get("all") === "true" || body?.all === true;
    const allOthers =
      request.nextUrl.searchParams.get("allOthers") === "true" || body?.allOthers === true;

    const ip = getClientIp(request);

    if (allDevices) {
      const revoked = await revokeAllUserSessions(ctx.userId, "USER_LOGOUT_ALL");
      await logAudit({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: "user.session.revoke_all",
        entityType: "user",
        entityId: ctx.userId,
        detail: { revokedCount: revoked },
        ip,
      });

      const res = NextResponse.json({ ok: true, revokedCount: revoked }, { status: 200 });
      clearAuthCookies(res);
      return res;
    }

    if (allOthers) {
      const revoked = await revokeAllUserSessions(
        ctx.userId,
        "USER_LOGOUT_OTHERS",
        ctx.sessionId ?? undefined
      );
      await logAudit({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: "user.session.revoke_others",
        entityType: "user",
        entityId: ctx.userId,
        detail: { revokedCount: revoked },
        ip,
      });

      return NextResponse.json({ ok: true, revokedCount: revoked }, { status: 200 });
    }

    if (!targetSessionId) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng chọn phiên cần đăng xuất.",
          },
        },
        { status: 422 }
      );
    }

    const ok = await revokeSessionById(targetSessionId, ctx.userId, "USER_REVOKE_SESSION");
    if (!ok) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Phiên đăng nhập không tồn tại." } },
        { status: 404 }
      );
    }

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "user.session.revoke",
      entityType: "user_session",
      entityId: targetSessionId,
      ip,
    });

    const res = NextResponse.json({ ok: true, revokedSessionId: targetSessionId }, { status: 200 });
    if (ctx.sessionId && targetSessionId === ctx.sessionId) {
      clearAuthCookies(res);
    }
    return res;
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "UNAUTHORIZED",
          message: error.message || "Không thể thu hồi phiên.",
        },
      },
      { status: error.statusCode || 401 }
    );
  }
}
