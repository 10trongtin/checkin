import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getInvitationFilename } from "@/lib/ticket/render";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ ticketCode: string }> }
) {
  try {
    const { ticketCode } = await context.params;
    if (!ticketCode) {
      return new NextResponse("Mã vé là bắt buộc", { status: 400 });
    }

    const regList = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.ticketCode, ticketCode.trim().toUpperCase()))
      .limit(1);

    if (regList.length === 0 || !regList[0].ticketCode || !regList[0].ticketSignature) {
      return new NextResponse("Vé không tồn tại hoặc chưa được duyệt", { status: 404 });
    }

    const reg = regList[0];

    const event = (
      await db
        .select()
        .from(schema.events)
        .where(eq(schema.events.id, reg.eventId))
        .limit(1)
    )[0];

    if (!event) {
      return new NextResponse("Vé không tồn tại", { status: 404 });
    }

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const hostCheck = await assertHostAllowsEvent(host, event.id, event.slug, reg.tenantId);
    if (!hostCheck.allowed) {
      return new NextResponse("Vé không tồn tại", { status: 404 });
    }
    if (hostCheck.suspended) {
      return new NextResponse("Tạm dừng", { status: 403 });
    }

    const agency = (
      await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.id, reg.agencyId))
        .limit(1)
    )[0];

    const attendeeType = (
      await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.id, reg.attendeeTypeId))
        .limit(1)
    )[0];

    let timeSlotLabel: string | undefined;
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

    const ticketCodeVal = reg.ticketCode;
    const ticketSigVal = reg.ticketSignature;
    if (!ticketCodeVal || !ticketSigVal) {
      return new NextResponse("Vé chưa có mã hoặc chữ ký", { status: 400 });
    }

    const isDownload = request.nextUrl.searchParams.get("download") === "true";
    const filename = getInvitationFilename(ticketCodeVal);
    const effectiveDomain = event
      ? await getEffectiveEventDomainInfo(event.id, event.slug)
      : null;

    const { buffer: pngBuffer } = await renderRegistrationInvitationCard({
      registration: reg,
      event: event || {
        id: reg.eventId,
        tenantId: reg.tenantId,
        name: "Picity Event",
        slug: "",
        startsAt: new Date().toISOString(),
        location: "Trung tâm hội nghị",
      },
      agencyName: agency?.name,
      attendeeTypeName: attendeeType?.name,
      timeSlotLabel,
      effectiveBaseUrl: effectiveDomain?.baseUrl,
      upload: false,
    });

    const disposition = isDownload
      ? `attachment; filename="${filename}"`
      : `inline; filename="${filename}"`;

    return new NextResponse(new Uint8Array(pngBuffer), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": disposition,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=3600",
      },
    });
  } catch (error: any) {
    return new NextResponse(error.message || "Lỗi tạo hình ảnh vé", { status: 500 });
  }
}
