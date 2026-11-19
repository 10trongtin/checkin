import { NextRequest, NextResponse } from "next/server";
import { eq, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { checkEmailSuppressed } from "@/lib/email/suppressions";
import { sendRegistrationEmail } from "@/lib/email/service";
import { assertHostAllowsEvent } from "@/lib/saas/host";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ ticketCode: string }> }
) {
  try {
    const { ticketCode } = await context.params;
    if (!ticketCode) {
      return NextResponse.json(
        { error: { code: "CODE_REQUIRED", message: "Mã vé là bắt buộc" } },
        { status: 400 }
      );
    }

    const regList = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.ticketCode, ticketCode.trim().toUpperCase()))
      .limit(1);

    if (regList.length === 0) {
      return NextResponse.json(
        { error: { code: "TICKET_NOT_FOUND", message: "Vé không tồn tại" } },
        { status: 404 }
      );
    }

    const reg = regList[0];

    const [eventRow] = await db
      .select({ id: schema.events.id, slug: schema.events.slug })
      .from(schema.events)
      .where(eq(schema.events.id, reg.eventId))
      .limit(1);

    if (!eventRow) {
      return NextResponse.json(
        { error: { code: "TICKET_NOT_FOUND", message: "Vé không tồn tại" } },
        { status: 404 }
      );
    }

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const hostCheck = await assertHostAllowsEvent(host, eventRow.id, eventRow.slug, reg.tenantId);
    if (!hostCheck.allowed) {
      return NextResponse.json(
        { error: { code: "TICKET_NOT_FOUND", message: "Vé không tồn tại" } },
        { status: 404 }
      );
    }
    if (hostCheck.suspended) {
      return NextResponse.json(
        { error: { code: "TENANT_SUSPENDED", message: "Tạm dừng" } },
        { status: 403 }
      );
    }

    // Block suppressed emails (HARD_BOUNCE / COMPLAINT / UNSUBSCRIBED) immediately (§8.4, C.8, E-18)
    const supCheck = await checkEmailSuppressed(reg.email, reg.tenantId);
    if (supCheck.suppressed) {
      return NextResponse.json(
        {
          error: {
            code: "EMAIL_SUPPRESSED",
            message: "Email này không nhận được thư (địa chỉ nằm trong danh sách loại trừ).",
          },
        },
        { status: 422 }
      );
    }

    // Rate limit check: max 5 resends / day per registration (§8.4, §15)
    const recentLogsQuery = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.emailLogs)
      .where(
        and(
          eq(schema.emailLogs.registrationId, reg.id),
          eq(schema.emailLogs.sentBy, "USER_SELF"),
          sql`${schema.emailLogs.createdAt} > NOW() - INTERVAL '24 hours'`
        )
      );

    const resendCount = recentLogsQuery[0]?.count || 0;
    if (resendCount >= 5) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: "Bạn đã vượt quá số lần gửi lại email trong ngày (tối đa 5 lần/ngày)",
          },
        },
        { status: 429 }
      );
    }

    // Send email via email service (§8.3, §8.4, §19.1)
    const sendResult = await sendRegistrationEmail({
      registrationId: reg.id,
      type: "INVITATION",
      sentBy: "USER_SELF",
    });

    if (!sendResult.success) {
      if (
        sendResult.errorCode === "EVENT_DAILY_QUOTA_DEFERRED" ||
        sendResult.errorCode === "CUSTOM_EMAIL_PENDING_NO_FALLBACK"
      ) {
        return NextResponse.json(
          {
            emailLogId: sendResult.emailLogId,
            status: "QUEUED",
            queued: true,
            errorCode: sendResult.errorCode,
            deferredUntilIso: sendResult.deferredUntilIso || null,
            message:
              sendResult.errorMessage ||
              "Thư đang được xếp hàng đợi để gửi ngay khi hạ tầng sẵn sàng.",
          },
          { status: 202 }
        );
      }

      const status =
        sendResult.errorCode === "EMAIL_SUPPRESSED"
          ? 422
          : sendResult.errorCode === "RECIPIENT_DAILY_LIMIT"
            ? 429
            : sendResult.errorCode === "EMAIL_SENDING_PAUSED"
              ? 403
              : 502;

      return NextResponse.json(
        {
          error: {
            code: sendResult.errorCode || "EMAIL_SEND_FAILED",
            message:
              sendResult.errorMessage ||
              "Không thể gửi email thiệp mời lúc này, vui lòng thử lại sau.",
          },
          emailLogId: sendResult.emailLogId,
        },
        { status }
      );
    }

    return NextResponse.json(
      {
        emailLogId: sendResult.emailLogId,
        status: "SENT",
        message: "Email thiệp mời đã được gửi thành công",
      },
      { status: 200 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý gửi email",
        },
      },
      { status: 500 }
    );
  }
}
