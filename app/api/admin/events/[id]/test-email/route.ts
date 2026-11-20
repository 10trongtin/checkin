import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { testSendEmail } from "@/lib/admin/email-settings";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * POST /api/admin/events/[id]/test-email (§10.3 Step 3, BT-32)
 * Sends a real test email to the logged-in Admin / Event Manager (or supplied toEmail),
 * logs email_logs (SENT or FAILED) + audit_logs, and persists emailCheckState = { status: "TESTED" }
 * ONLY when real sending succeeds.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    let body: { toEmail?: string } = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const actorEmail = (ctx.email || "").trim().toLowerCase();
    const requestedTo = typeof body.toEmail === "string" ? body.toEmail.trim().toLowerCase() : "";
    if (requestedTo && (!requestedTo.includes("@") || requestedTo.includes(" "))) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_EMAIL",
            message: "Địa chỉ email kiểm tra không hợp lệ",
          },
        },
        { status: 400 }
      );
    }
    if (requestedTo && requestedTo !== actorEmail) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "TEST_EMAIL_SELF_ONLY",
            message: `Chỉ được gửi Email kiểm tra tới chính địa chỉ đăng nhập của bạn (${actorEmail}).`,
          },
        },
        { status: 403 }
      );
    }

    const toEmail = actorEmail;
    if (!toEmail || !toEmail.includes("@")) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_EMAIL",
            message: "Không xác định được email người nhận hợp lệ để gửi thử",
          },
        },
        { status: 400 }
      );
    }

    const [event] = await db
      .select({
        id: schema.events.id,
        name: schema.events.name,
        invitationConfig: schema.events.invitationConfig,
      })
      .from(schema.events)
      .where(and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId)))
      .limit(1);

    if (!event) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const [activeDomain] = await db
      .select({ id: schema.eventDomains.id })
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.eventId, id),
          eq(schema.eventDomains.tenantId, ctx.tenantId),
          eq(schema.eventDomains.status, "ACTIVE")
        )
      )
      .orderBy(desc(schema.eventDomains.isPrimary))
      .limit(1);

    const result = await testSendEmail(ctx.tenantId, toEmail, activeDomain?.id || null, {
      eventId: id,
      eventName: event.name,
      actorUserId: ctx.userId,
      actorEmail,
      sentBy: "ADMIN",
      ip: getClientIp(request),
    });

    if (!result.success && result.statusCode && result.statusCode >= 400) {
      return NextResponse.json(
        {
          success: false,
          message: result.message,
          error: {
            code: result.errorCode || "EMAIL_TEST_REJECTED",
            message: result.message,
          },
        },
        { status: result.statusCode }
      );
    }

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message,
          emailLogId: result.emailLogId || null,
          status: result.status || "FAILED",
          error: {
            code: "EMAIL_SEND_FAILED",
            message: result.message,
          },
        },
        { status: 200 }
      );
    }

    const prevInv =
      event.invitationConfig && typeof event.invitationConfig === "object"
        ? (event.invitationConfig as Record<string, any>)
        : {};
    const nextInv = {
      ...prevInv,
      emailCheckState: {
        status: "TESTED",
        testedAt: new Date().toISOString(),
        testedByEmail: toEmail,
      },
    };

    await db
      .update(schema.events)
      .set({
        invitationConfig: nextInv,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId)));

    return NextResponse.json({
      success: true,
      message: result.message,
      emailLogId: result.emailLogId || null,
      status: result.status || "SENT",
      emailCheckState: nextInv.emailCheckState,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi gửi thử email kiểm tra",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
