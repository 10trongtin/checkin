import { eq, and, sql } from "drizzle-orm";
import { registrations, events } from "@/db/schema";
import { verifyTicketSignature } from "./crypto";
import type { AppDatabase } from "@/lib/db";

export type TicketVerificationCode =
  | "SUCCESS"
  | "ALREADY_CHECKED_IN"
  | "INVALID"
  | "EXPIRED"
  | "WRONG_EVENT";

export interface VerifyTicketInput {
  ticketCode: string;
  signature: string;
  expectedEventId: string;
  tenantId: string;
  receptionistUserId?: string;
  checkinMethod?: "QR" | "MANUAL" | "ADMIN";
  actualGuestCount?: number; // §25.6
  sourceIp?: string;
  userAgent?: string;
}

export interface VerifyTicketResult {
  code: TicketVerificationCode;
  message: string;
  registration?: {
    id: string;
    fullName: string;
    phone: string;
    email: string;
    status: string;
    checkedInAt?: string | null;
    ticketCode?: string | null;
    eventId: string;
    attendeeTypeId: string;
    actualGuestCount?: number | null;
    checkedInPartySize?: number | null;
  };
  event?: {
    id: string;
    name: string;
  };
}

/**
 * Verifies a ticket and atomically checks in the attendee (§7.3, §7.4).
 * Must be executed within a tenant context.
 */
export async function verifyAndCheckInTicket(
  tx: AppDatabase,
  input: VerifyTicketInput
): Promise<VerifyTicketResult> {
  const {
    ticketCode,
    signature,
    expectedEventId,
    tenantId,
    receptionistUserId,
    checkinMethod = "QR",
    actualGuestCount,
    sourceIp,
    userAgent,
  } = input;

  if (!ticketCode || !signature || !expectedEventId) {
    return {
      code: "INVALID",
      message: "Thông tin vé không hợp lệ",
    };
  }

  // 1. Signature Verification (§7.2)
  const isSignatureValid = verifyTicketSignature(ticketCode, expectedEventId, signature);
  if (!isSignatureValid) {
    // Constant-time check failed or invalid signature (§7.2)
    return {
      code: "INVALID",
      message: "Chữ ký vé không hợp lệ",
    };
  }

  // 2. Query ticket record from database
  const [reg] = await tx
    .select({
      id: registrations.id,
      tenantId: registrations.tenantId,
      eventId: registrations.eventId,
      agencyId: registrations.agencyId,
      attendeeTypeId: registrations.attendeeTypeId,
      fullName: registrations.fullName,
      phone: registrations.phone,
      email: registrations.email,
      status: registrations.status,
      ticketCode: registrations.ticketCode,
      checkedInAt: registrations.checkedInAt,
      actualGuestCount: registrations.actualGuestCount,
      checkedInPartySize: registrations.checkedInPartySize,
      ticketExpiresAt: events.ticketExpiresAt,
      eventEndsAt: events.endsAt,
      eventName: events.name,
    })
    .from(registrations)
    .innerJoin(events, eq(registrations.eventId, events.id))
    .where(
      and(
        eq(registrations.tenantId, tenantId),
        eq(registrations.ticketCode, ticketCode.trim())
      )
    )
    .limit(1);

  if (!reg) {
    return {
      code: "INVALID",
      message: "Không tìm thấy vé trong hệ thống",
    };
  }

  // 3. Event Scope Check (§7.4)
  if (reg.eventId !== expectedEventId) {
    return {
      code: "WRONG_EVENT",
      message: "Vé thuộc sự kiện khác với sự kiện đang quét",
      registration: {
        id: reg.id,
        fullName: reg.fullName,
        phone: reg.phone,
        email: reg.email,
        status: reg.status,
        eventId: reg.eventId,
        attendeeTypeId: reg.attendeeTypeId,
      },
      event: {
        id: reg.eventId,
        name: reg.eventName,
      },
    };
  }

  // 4. Status Check (§7.3: cancelled / revoked -> INVALID)
  if (reg.status === "CANCELLED" || reg.status === "REJECTED" || reg.status === "EXPIRED") {
    return {
      code: "INVALID",
      message: "Vé đã bị huỷ hoặc không còn hiệu lực",
      registration: {
        id: reg.id,
        fullName: reg.fullName,
        phone: reg.phone,
        email: reg.email,
        status: reg.status,
        eventId: reg.eventId,
        attendeeTypeId: reg.attendeeTypeId,
      },
    };
  }

  // 5. Expiration Check (§7.3)
  const now = new Date();
  const effectiveExpiration = reg.ticketExpiresAt
    ? new Date(reg.ticketExpiresAt)
    : new Date(new Date(reg.eventEndsAt).getTime() + 12 * 3600 * 1000);

  if (now > effectiveExpiration) {
    return {
      code: "EXPIRED",
      message: "Vé đã hết hạn sử dụng",
      registration: {
        id: reg.id,
        fullName: reg.fullName,
        phone: reg.phone,
        email: reg.email,
        status: reg.status,
        eventId: reg.eventId,
        attendeeTypeId: reg.attendeeTypeId,
      },
    };
  }

  // 6. Already Checked In Check (§7.3)
  if (reg.status === "CHECKED_IN" || reg.checkedInAt) {
    return {
      code: "ALREADY_CHECKED_IN",
      message: "Vé đã được check-in trước đó",
      registration: {
        id: reg.id,
        fullName: reg.fullName,
        phone: reg.phone,
        email: reg.email,
        status: reg.status,
        checkedInAt: reg.checkedInAt,
        ticketCode: reg.ticketCode,
        eventId: reg.eventId,
        attendeeTypeId: reg.attendeeTypeId,
      },
    };
  }

  // 7. Atomic Check-in Update (§7.3)
  // WHERE checkedInAt IS NULL ensures atomic race condition prevention
  const partySize = 1 + (actualGuestCount ?? 0);
  const nowIso = now.toISOString();

  const [updated] = await tx
    .update(registrations)
    .set({
      status: "CHECKED_IN",
      checkedInAt: nowIso,
      checkedInBy: receptionistUserId || null,
      checkinMethod,
      actualGuestCount: actualGuestCount ?? null,
      checkedInPartySize: partySize,
      sourceIp: sourceIp || null,
      userAgent: userAgent || null,
    })
    .where(
      and(
        eq(registrations.id, reg.id),
        sql`"checkedInAt" IS NULL`
      )
    )
    .returning();

  if (!updated) {
    // Another concurrent receptionist won the race
    const [fresh] = await tx
      .select({ checkedInAt: registrations.checkedInAt })
      .from(registrations)
      .where(eq(registrations.id, reg.id));

    return {
      code: "ALREADY_CHECKED_IN",
      message: "Vé vừa được check-in bởi một thiết bị khác",
      registration: {
        id: reg.id,
        fullName: reg.fullName,
        phone: reg.phone,
        email: reg.email,
        status: "CHECKED_IN",
        checkedInAt: fresh?.checkedInAt || nowIso,
        ticketCode: reg.ticketCode,
        eventId: reg.eventId,
        attendeeTypeId: reg.attendeeTypeId,
      },
    };
  }

  return {
    code: "SUCCESS",
    message: "Check-in thành công",
    registration: {
      id: updated.id,
      fullName: updated.fullName,
      phone: updated.phone,
      email: updated.email,
      status: updated.status,
      checkedInAt: updated.checkedInAt,
      ticketCode: updated.ticketCode,
      eventId: updated.eventId,
      attendeeTypeId: updated.attendeeTypeId,
      actualGuestCount: updated.actualGuestCount,
      checkedInPartySize: updated.checkedInPartySize,
    },
    event: {
      id: reg.eventId,
      name: reg.eventName,
    },
  };
}
