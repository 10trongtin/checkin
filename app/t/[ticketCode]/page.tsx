import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { resolvePoweredByBranding, formatPoweredByLabel } from "@/lib/billing/branding";
import { SuspendedView } from "@/components/suspended-view";
import { TicketClientView } from "./ticket-client-view";

interface PageProps {
  params: Promise<{ ticketCode: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { ticketCode } = await params;
  return {
    title: `Thiệp mời điện tử ${ticketCode.toUpperCase()} | Picity`,
    description: `Thiệp mời tham dự sự kiện và mã QR check-in - ${ticketCode.toUpperCase()}`,
    other: {
      "Content-Security-Policy": "frame-ancestors 'none';",
    },
  };
}

export default async function TicketPage({ params }: PageProps) {
  const { ticketCode } = await params;
  const cleanCode = ticketCode.trim().toUpperCase();

  const regList = await db
    .select()
    .from(schema.registrations)
    .where(eq(schema.registrations.ticketCode, cleanCode))
    .limit(1);

  if (regList.length === 0 || !regList[0].ticketCode) {
    notFound();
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
    notFound();
  }

  const reqHeaders = await headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  const hostCheck = await assertHostAllowsEvent(
    host,
    event.id,
    event.slug,
    reg.tenantId
  );
  if (!hostCheck.allowed) {
    notFound();
  }
  if (hostCheck.suspended) {
    return <SuspendedView />;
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

  const emailParts = reg.email.split("@");
  const maskedEmail =
    emailParts.length === 2
      ? `${emailParts[0].slice(0, 1)}***@${emailParts[1]}`
      : "***@***";

  const poweredBy = await resolvePoweredByBranding(event.tenantId, event.id);

  const ticketData = {
    ticketCode: reg.ticketCode!,
    fullName: reg.fullName,
    agencyName: agency?.name || "",
    attendeeTypeName: attendeeType?.name || "",
    attendeeTypeColorHex: attendeeType?.colorHex || "#2563EB",
    timeSlotLabel,
    plannedGuestCount: reg.plannedGuestCount,
    status: reg.status,
    checkedInAt: reg.checkedInAt,
    emailMasked: maskedEmail,
    eventName: event?.name || "Sự kiện Picity",
    eventLocation: event?.location || "Trung tâm hội nghị",
    eventStartsAt: event?.startsAt || new Date().toISOString(),
    invitationImageUrl: `/api/public/tickets/${reg.ticketCode}/image`,
    downloadImageUrl: `/api/public/tickets/${reg.ticketCode}/image?download=true`,
    poweredBy: {
      visible: poweredBy.visible,
      text: formatPoweredByLabel(poweredBy.text),
    },
  };

  return <TicketClientView ticketData={ticketData} />;
}
