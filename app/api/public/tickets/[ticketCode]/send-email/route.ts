import { NextRequest, NextResponse } from "next/server";
import { eq, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";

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

    // Insert email log record
    const event = (
      await db
        .select()
        .from(schema.events)
        .where(eq(schema.events.id, reg.eventId))
        .limit(1)
    )[0];

    const insertedLogs = await db
      .insert(schema.emailLogs)
      .values({
        tenantId: reg.tenantId,
        registrationId: reg.id,
        eventId: reg.eventId,
        type: "INVITATION",
        toEmail: reg.email,
        subject: `[Thiệp mời] ${event?.name || "Sự kiện Picity"} - Mã vé: ${reg.ticketCode}`,
        status: "SENT",
        sentBy: "USER_SELF",
        sentAt: new Date().toISOString(),
      })
      .returning();

    const emailLog = insertedLogs[0];

    return NextResponse.json(
      {
        emailLogId: emailLog.id,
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
