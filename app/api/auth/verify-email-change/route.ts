import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { verifyAndConsumeAuthToken } from "@/lib/auth/tokens";
import { getSupabaseServiceClient } from "@/lib/auth/supabase";
import { revokeAllUserSessions } from "@/lib/auth/sessions";

/**
 * Verifies Admin-initiated email change token and updates email in users + Supabase Auth (§11.1).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token.trim() : "";

    if (!token) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu mã xác minh email." } },
        { status: 422 }
      );
    }

    const consumed = await verifyAndConsumeAuthToken(token, "EMAIL_CHANGE");
    if (!consumed || !consumed.targetEmail) {
      return NextResponse.json(
        {
          error: {
            code: "EMAIL_TOKEN_INVALID",
            message: "Liên kết xác minh email đã hết hạn hoặc không hợp lệ.",
          },
        },
        { status: 422 }
      );
    }

    const nextEmail = consumed.targetEmail.trim().toLowerCase();

    const [conflict] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.email, nextEmail), ne(schema.users.id, consumed.userId)))
      .limit(1);

    if (conflict) {
      return NextResponse.json(
        {
          error: {
            code: "USER_EMAIL_TAKEN",
            message: "Email mới đã được sử dụng bởi tài khoản khác.",
          },
        },
        { status: 409 }
      );
    }

    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, consumed.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json(
        { error: { code: "USER_NOT_FOUND", message: "Tài khoản không tồn tại." } },
        { status: 404 }
      );
    }

    const supabaseAdmin = getSupabaseServiceClient();
    if (supabaseAdmin && user.authUserId && process.env.NODE_ENV !== "test") {
      const authRes = await supabaseAdmin.auth.admin.updateUserById(user.authUserId, {
        email: nextEmail,
        email_confirm: true,
      });
      if (authRes.error) {
        return NextResponse.json(
          {
            error: {
              code: "AUTH_SERVICE_UNAVAILABLE",
              message: authRes.error.message || "Không cập nhật được email trên Supabase Auth.",
            },
          },
          { status: 503 }
        );
      }
    }

    await db
      .update(schema.users)
      .set({
        email: nextEmail,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.users.id, user.id));

    await revokeAllUserSessions(user.id, "EMAIL_CHANGED");

    await logAudit({
      tenantId: user.tenantId ?? null,
      actorUserId: user.id,
      action: "user.email.verify",
      entityType: "user",
      entityId: user.id,
      detail: { previousEmail: user.email, newEmail: nextEmail },
      ip: getClientIp(request),
    });

    return NextResponse.json({ ok: true, email: nextEmail }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error?.message || "Không thể xác minh email mới.",
        },
      },
      { status: 500 }
    );
  }
}
