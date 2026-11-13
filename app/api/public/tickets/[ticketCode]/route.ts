import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { assertHostAllowsEvent } from "@/lib/saas/host";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ ticketCode: string }> }
) {
  try {
    // 1. Rate Limit: 60 req / min / IP (§12.2)
    const ip = getClientIp(request);
    const rateCheck = checkRateLimit(`ticket:${ip}`, 60, 60);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: { code: "RATE_LIMITED", message: "Quá nhiều yêu cầu. Vui lòng thử lại sau giây lát." } },
        { status: 429 }
      );
    }

    const { ticketCode } = await context.params;
    if (!ticketCode) {
      return NextResponse.json(
        { error: { code: "CODE_REQUIRED", message: "Mã vé là bắt buộc" } },
        { status: 400 }
      );
    }

    const regList = await db
      .select({
        id: schema.registrations.id,
        ticketCode: schema.registrations.ticketCode,
        fullName: schema.registrations.fullName,
        email: schema.registrations.email,
        phone: schema.registrations.phone,
        status: schema.registrations.status,
        checkedInAt: schema.registrations.checkedInAt,
        invitationImageUrl: schema.registrations.invitationImageUrl,
        plannedGuestCount: schema.registrations.plannedGuestCount,
        tenantId: schema.registrations.tenantId,
        eventId: schema.registrations.eventId,
        agencyId: schema.registrations.agencyId,
        attendeeTypeId: schema.registrations.attendeeTypeId,
        timeSlotId: schema.registrations.timeSlotId,
      })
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

    // Fetch related event
    const event = (
      await db
        .select()
        .from(schema.events)
        .where(eq(schema.events.id, reg.eventId))
        .limit(1)
    )[0];

    if (!event) {
      return NextResponse.json(
        { error: { code: "TICKET_NOT_FOUND", message: "Vé không tồn tại" } },
        { status: 404 }
      );
    }

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const hostCheck = await assertHostAllowsEvent(host, event.id, event.slug, reg.tenantId);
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

    // Fetch agency
    const agency = (
      await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.id, reg.agencyId))
        .limit(1)
    )[0];

    // Fetch attendee type
    const attendeeType = (
      await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.id, reg.attendeeTypeId))
        .limit(1)
    )[0];

    // Fetch time slot if any
    let timeSlotLabel: string | null = null;
    if (reg.timeSlotId) {
      const slot = (
        await db
          .select()
          .from(schema.eventTimeSlots)
          .where(eq(schema.eventTimeSlots.id, reg.timeSlotId))
          .limit(1)
      )[0];
      if (slot) timeSlotLabel = slot.label;
    }

    // Mask email: e.g. "tin@example.com" -> "t**@example.com"
    const emailParts = reg.email.split("@");
    const maskedEmail =
      emailParts.length === 2
        ? `${emailParts[0].slice(0, 1)}***@${emailParts[1]}`
        : "***@***";

    return NextResponse.json(
      {
        ticketCode: reg.ticketCode,
        fullName: reg.fullName,
        agencyName: agency?.name || "",
        attendeeTypeName: attendeeType?.name || "",
        attendeeTypeColorHex: attendeeType?.colorHex || "#2563EB",
        timeSlotLabel,
        plannedGuestCount: reg.plannedGuestCount,
        event: {
          id: event?.id,
          name: event?.name,
          slug: event?.slug,
          startsAt: event?.startsAt,
          endsAt: event?.endsAt,
          location: event?.location,
          coverImageUrl: event?.coverImageUrl,
        },
        status: reg.status,
        checkedInAt: reg.checkedInAt,
        invitationImageUrl: reg.invitationImageUrl || `/api/public/tickets/${reg.ticketCode}/image`,
        emailMasked: maskedEmail,
      },
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý hệ thống",
        },
      },
      { status: 500 }
    );
  }
}
