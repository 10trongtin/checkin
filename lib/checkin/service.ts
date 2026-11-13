import { eq, and, sql, desc } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { verifyTicketSignature, signTicket } from "@/lib/ticket/crypto";
import { generateTicketCode } from "@/lib/ticket/code";
import { broadcastLcdWelcome, LcdWelcomeMessage } from "@/lib/lcd/events";
import { dispatchDataPush } from "@/lib/integrations/push";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import {
  CheckinResultCode,
  AttendeeTypeSummary,
  VerifyCheckinInput,
  VerifyCheckinResult,
  ManualLookupInput,
  ManualLookupResult,
  WalkInRegistrationInput,
  FallbackListResult,
  FallbackListAttendee,
} from "./types";

/**
 * Parses QR payload URL or query string to extract ticketCode and signature (§7.2).
 */
export function parseQrPayload(payload: string): { ticketCode: string; signature?: string } | null {
  if (!payload || typeof payload !== "string") return null;
  const trimmed = payload.trim();

  // 1. Full URL (https://domain/checkin/verify?t=...&s=...)
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const url = new URL(trimmed);
      const t = url.searchParams.get("t");
      const s = url.searchParams.get("s");
      if (t) {
        return { ticketCode: t.trim().toUpperCase(), signature: s ? s.trim() : undefined };
      }
    } catch {
      // Fall through to query parser
    }
  }

  // 2. Query string format (t=PCT-123456&s=...)
  if (trimmed.includes("t=")) {
    try {
      const queryStr = trimmed.startsWith("?") ? trimmed.slice(1) : trimmed;
      const params = new URLSearchParams(queryStr);
      const t = params.get("t");
      const s = params.get("s");
      if (t) {
        return { ticketCode: t.trim().toUpperCase(), signature: s ? s.trim() : undefined };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Direct ticket code: e.g. PCT-8K2F9A
  if (/^[A-Z0-9]+-[A-Z0-9]+$/i.test(trimmed)) {
    return { ticketCode: trimmed.toUpperCase() };
  }

  return null;
}

/**
 * Masks phone number for display (§10.1, §11).
 * Shows first 3 digits and last 3 digits, masking middle (e.g. 090****899).
 */
export function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return phone || "";
  const start = phone.slice(0, 3);
  const end = phone.slice(-3);
  return `${start}****${end}`;
}

/**
 * Checks if the attendee has granted LCD_DISPLAY consent (§25.9, §10.2).
 */
async function hasLcdDisplayConsent(registrationId: string): Promise<boolean> {
  const consents = await db
    .select()
    .from(schema.registrationConsents)
    .where(
      and(
        eq(schema.registrationConsents.registrationId, registrationId),
        eq(schema.registrationConsents.purposeKey, "LCD_DISPLAY")
      )
    )
    .orderBy(desc(schema.registrationConsents.createdAt))
    .limit(1);

  if (consents.length === 0) return false;
  return consents[0].granted;
}

/**
 * Core check-in verification function (§7.3, §7.4, API #6).
 * Performs atomic check-in: exactly one winner when 2 receptionists scan concurrently.
 */
export async function verifyAndCheckIn(input: VerifyCheckinInput): Promise<VerifyCheckinResult> {
  const { payload, eventId, tenantId, actualGuestCount, checkedInBy, checkinMethod = "QR" } = input;

  let ticketCode = input.ticketCode?.trim().toUpperCase();
  let signature: string | undefined;

  if (payload) {
    const parsed = parseQrPayload(payload);
    if (!parsed) {
      return { result: "INVALID", message: "Mã không hợp lệ" };
    }
    ticketCode = parsed.ticketCode;
    signature = parsed.signature;
  }

  if (!ticketCode) {
    return { result: "INVALID", message: "Mã không hợp lệ" };
  }

  // 1. Look up registration by ticket code
  const regList = await db
    .select({
      reg: schema.registrations,
      event: schema.events,
      agency: schema.agencies,
      attendeeType: schema.attendeeTypes,
    })
    .from(schema.registrations)
    .innerJoin(schema.events, eq(schema.registrations.eventId, schema.events.id))
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .where(
      tenantId
        ? and(
            eq(schema.registrations.ticketCode, ticketCode),
            eq(schema.registrations.tenantId, tenantId)
          )
        : eq(schema.registrations.ticketCode, ticketCode)
    )
    .limit(1);

  if (regList.length === 0) {
    return { result: "INVALID", message: "Mã không hợp lệ" };
  }

  const { reg, event, agency, attendeeType } = regList[0];

  // If status is CANCELLED, REJECTED, or REVOKED
  if (reg.status === "CANCELLED" || reg.status === "REJECTED") {
    return { result: "INVALID", message: "Mã vé đã bị hủy hoặc từ chối" };
  }

  // 2. Check if belongs to current event session (§7.4)
  if (eventId && reg.eventId !== eventId) {
    return {
      result: "WRONG_EVENT",
      message: "Vé thuộc sự kiện khác với sự kiện hiện tại",
    };
  }

  // 3. Verify signature if provided or if QR method (§7.2)
  if (signature) {
    const isValidSig = verifyTicketSignature(ticketCode, reg.eventId, signature);
    if (!isValidSig) {
      return { result: "INVALID", message: "Chữ ký vé không hợp lệ" };
    }
  }

  // 4. Check expiry (§7.3)
  const now = new Date();
  let expiresAt: Date;
  if (event.ticketExpiresAt) {
    expiresAt = new Date(event.ticketExpiresAt);
  } else {
    // Default: end of event date + 12 hours
    const end = new Date(event.endsAt);
    expiresAt = new Date(end.getTime() + 12 * 60 * 60 * 1000);
  }

  if (now > expiresAt) {
    return {
      result: "EXPIRED",
      message: "Vé đã hết hạn sử dụng",
    };
  }

  const attendeeTypeSummary = attendeeType
    ? {
        id: attendeeType.id,
        code: attendeeType.code,
        name: attendeeType.name,
        colorHex: attendeeType.colorHex,
        receptionNote: attendeeType.receptionNote,
      }
    : {
        id: "",
        code: "KHACH",
        name: "Khách mời",
        colorHex: "#1E90FF",
        receptionNote: null,
      };

  // 5. Check if already checked in (§7.3)
  if (reg.checkedInAt) {
    return {
      result: "ALREADY_CHECKED_IN",
      message: "Vé đã được quét trước đó",
      registrationId: reg.id,
      ticketCode: reg.ticketCode || "",
      fullName: reg.fullName,
      phoneMasked: maskPhone(reg.phone),
      agencyName: agency?.name || "Khách mời",
      attendeeType: attendeeTypeSummary,
      plannedGuestCount: reg.plannedGuestCount,
      actualGuestCount: reg.actualGuestCount ?? undefined,
      checkedInPartySize: reg.checkedInPartySize ?? undefined,
      firstCheckedInAt: reg.checkedInAt,
      checkedInAt: reg.checkedInAt,
    };
  }

  // 6. Atomic check-in update: WHERE checkedInAt IS NULL (§7.3, §10.1)
  const actualGuests = typeof actualGuestCount === "number" && actualGuestCount >= 0
    ? actualGuestCount
    : reg.plannedGuestCount;
  const checkedInPartySize = 1 + actualGuests;
  const checkinTime = new Date().toISOString();

  const updateResult = await db
    .update(schema.registrations)
    .set({
      status: "CHECKED_IN",
      checkedInAt: checkinTime,
      checkedInBy: checkedInBy || null,
      checkinMethod,
      actualGuestCount: actualGuests,
      checkedInPartySize,
      updatedAt: checkinTime,
    })
    .where(
      and(
        eq(schema.registrations.id, reg.id),
        sql`${schema.registrations.checkedInAt} IS NULL`
      )
    )
    .returning();

  // Concurrency check: if 0 rows returned, another receptionist won the race!
  if (updateResult.length === 0) {
    // Re-read existing check-in time
    const updated = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, reg.id))
      .limit(1);

    return {
      result: "ALREADY_CHECKED_IN",
      message: "Vé vừa được quét bởi máy khác",
      registrationId: reg.id,
      ticketCode: reg.ticketCode || "",
      fullName: reg.fullName,
      phoneMasked: maskPhone(reg.phone),
      agencyName: agency?.name || "Khách mời",
      attendeeType: attendeeTypeSummary,
      firstCheckedInAt: updated[0]?.checkedInAt || checkinTime,
      checkedInAt: updated[0]?.checkedInAt || checkinTime,
    };
  }

  // 7. Check consent for LCD screen avatar display (§25.9, §10.2)
  const consentLcd = await hasLcdDisplayConsent(reg.id);
  const displayAvatar = consentLcd ? reg.avatarUrl : null;

  // 8. Publish welcome event to LCD screen (§10.2)
  const welcomeMsg: LcdWelcomeMessage = {
    id: reg.id,
    registrationId: reg.id,
    eventId: reg.eventId,
    fullName: reg.fullName,
    agencyName: agency?.name || "Khách mời",
    attendeeTypeName: attendeeTypeSummary.name,
    attendeeTypeColorHex: attendeeTypeSummary.colorHex,
    avatarUrl: displayAvatar,
    checkedInAt: checkinTime,
    checkedInPartySize,
    timestamp: Date.now(),
  };
  await broadcastLcdWelcome(welcomeMsg);

  // 9. Asynchronously dispatch outbound webhook for CHECKED_IN (§25.8)
  dispatchDataPush({
    eventId: reg.eventId,
    tenantId: reg.tenantId,
    registrationId: reg.id,
    eventKind: "CHECKED_IN",
    dedupeKey: `push:${reg.id}:CHECKED_IN`,
  }).catch((err: any) => {
    console.error("Failed to push CHECKED_IN integration:", err);
  });

  return {
    result: "SUCCESS",
    message: "Check-in thành công",
    registrationId: reg.id,
    ticketCode: reg.ticketCode || "",
    fullName: reg.fullName,
    phoneMasked: maskPhone(reg.phone),
    agencyName: agency?.name || "Khách mời",
    attendeeType: attendeeTypeSummary,
    avatarUrl: displayAvatar,
    plannedGuestCount: reg.plannedGuestCount,
    actualGuestCount: actualGuests,
    checkedInPartySize,
    checkedInAt: checkinTime,
  };
}

/**
 * Step 1 of Manual Lookup: Search attendee by ticketCode or phone (§10.1, API #7).
 */
export async function manualLookup(input: ManualLookupInput): Promise<ManualLookupResult> {
  const { eventId, tenantId, ticketCode, phone } = input;
  if (!eventId) {
    return { found: false, message: "Mã sự kiện là bắt buộc" };
  }
  if (!ticketCode && !phone) {
    return { found: false, message: "Vui lòng nhập mã vé hoặc số điện thoại" };
  }

  let condition = tenantId
    ? and(eq(schema.registrations.eventId, eventId), eq(schema.registrations.tenantId, tenantId))
    : and(eq(schema.registrations.eventId, eventId));

  if (ticketCode) {
    condition = and(condition, eq(schema.registrations.ticketCode, ticketCode.trim().toUpperCase()));
  } else if (phone) {
    const cleanPhone = phone.trim().replace(/\D/g, "");
    condition = and(condition, eq(schema.registrations.phone, cleanPhone));
  }

  const list = await db
    .select({
      reg: schema.registrations,
      agency: schema.agencies,
      attendeeType: schema.attendeeTypes,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .where(condition)
    .limit(1);

  if (list.length === 0) {
    return { found: false, message: "Không tìm thấy thông tin đăng ký" };
  }

  const { reg, agency, attendeeType } = list[0];

  const attendeeTypeSummary: AttendeeTypeSummary = attendeeType
    ? {
        id: attendeeType.id,
        code: attendeeType.code,
        name: attendeeType.name,
        colorHex: attendeeType.colorHex,
        receptionNote: attendeeType.receptionNote,
      }
    : {
        id: "",
        code: "KHACH",
        name: "Khách mời",
        colorHex: "#1E90FF",
        receptionNote: null,
      };

  return {
    found: true,
    registration: {
      id: reg.id,
      ticketCode: reg.ticketCode || "",
      fullName: reg.fullName,
      phoneMasked: maskPhone(reg.phone),
      agencyName: agency?.name || "Khách mời",
      attendeeType: attendeeTypeSummary,
      avatarUrl: reg.avatarUrl,
      status: reg.status,
      checkedInAt: reg.checkedInAt,
      plannedGuestCount: reg.plannedGuestCount,
      actualGuestCount: reg.actualGuestCount,
    },
  };
}

/**
 * Walk-in registration at the booth (§25.6, API #29).
 */
export async function walkInRegisterAndCheckIn(input: WalkInRegistrationInput): Promise<{
  success: boolean;
  registrationId?: string;
  ticketCode?: string;
  ticketUrl?: string;
  checkinResult?: VerifyCheckinResult;
  error?: { code: string; message: string };
}> {
  const {
    eventId,
    fullName,
    phone,
    email = "",
    agencyId,
    attendeeTypeId,
    timeSlotId,
    plannedGuestCount = 0,
    actualGuestCount,
    checkInNow = true,
    consents = [],
    customFields = {},
    checkedInBy,
    forceOverCapacity = false,
    overrideReason,
  } = input;

  // 1. Fetch event
  const eventList = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (eventList.length === 0) {
    return { success: false, error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } };
  }
  const event = eventList[0];

  const cleanPhone = phone.trim().replace(/\D/g, "");
  const partySize = 1 + plannedGuestCount;

  // 2. Capacity Check (§25.5) unless overridden
  if (!forceOverCapacity) {
    if (event.capacity !== null && event.capacity !== undefined) {
      const currentEventGuests = await db
        .select({
          total: sql<number>`coalesce(sum(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.eventId, eventId),
            sql`${schema.registrations.status} not in ('CANCELLED', 'REJECTED')`
          )
        );

      if ((currentEventGuests[0]?.total || 0) + partySize > event.capacity) {
        return {
          success: false,
          error: {
            code: "EVENT_FULL",
            message: "Sự kiện đã hết chỗ. Cần quyền vượt sức chứa để đăng ký tại quầy.",
          },
        };
      }
    }
  } else {
    // Record override audit log (§25.6)
    await db.insert(schema.auditLogs).values({
      tenantId: event.tenantId,
      actorUserId: checkedInBy || null,
      action: "registration.walk_in.over_capacity_override",
      entityType: "registration",
      detail: { eventId, fullName, cleanPhone, overrideReason },
    });
  }

  // 3. Generate ticket code + signature
  const ticketCode = generateTicketCode(event.ticketPrefix || "PCT");
  const signature = signTicket(ticketCode, event.id);

  const initialStatus = checkInNow ? "CHECKED_IN" : "REGISTERED";
  const nowIso = new Date().toISOString();
  const effectiveActualGuests = typeof actualGuestCount === "number" ? actualGuestCount : plannedGuestCount;
  const effectivePartySize = 1 + effectiveActualGuests;

  const insertedReg = await db
    .insert(schema.registrations)
    .values({
      tenantId: event.tenantId,
      eventId: event.id,
      agencyId,
      attendeeTypeId,
      timeSlotId: timeSlotId || null,
      fullName: fullName.trim(),
      phone: cleanPhone,
      email: email.trim(),
      plannedGuestCount,
      actualGuestCount: checkInNow ? effectiveActualGuests : null,
      checkedInPartySize: checkInNow ? effectivePartySize : null,
      registrationSource: "WALK_IN",
      ticketCode,
      ticketSignature: signature,
      status: initialStatus,
      checkedInAt: checkInNow ? nowIso : null,
      checkedInBy: checkInNow ? checkedInBy || null : null,
      checkinMethod: checkInNow ? "ADMIN" : null,
      customFields,
    })
    .returning();

  const reg = insertedReg[0];

  // 4. Save consents (§25.9)
  for (const c of consents) {
    await db.insert(schema.registrationConsents).values({
      tenantId: event.tenantId,
      registrationId: reg.id,
      purposeKey: c.purposeKey,
      granted: c.granted,
      textVersion: "1.0",
      textHash: "hash-walk-in",
      source: "WALK_IN",
    });
  }

  const effectiveDomain = await getEffectiveEventDomainInfo(event.id, event.slug);
  const ticketUrl = `${effectiveDomain.baseUrl}/t/${ticketCode}`;

  let checkinResult: VerifyCheckinResult | undefined;
  if (checkInNow) {
    const consentLcd = consents.find((c) => c.purposeKey === "LCD_DISPLAY")?.granted ?? false;
    const agencyRow = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.id, agencyId))
      .limit(1);

    const typeRow = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.id, attendeeTypeId))
      .limit(1);

    const attendeeTypeSummary: AttendeeTypeSummary = typeRow[0]
      ? {
          id: typeRow[0].id,
          code: typeRow[0].code,
          name: typeRow[0].name,
          colorHex: typeRow[0].colorHex,
          receptionNote: typeRow[0].receptionNote,
        }
      : {
          id: "",
          code: "KHACH",
          name: "Khách mời",
          colorHex: "#1E90FF",
          receptionNote: null,
        };

    const welcomeMsg: LcdWelcomeMessage = {
      id: reg.id,
      registrationId: reg.id,
      eventId: reg.eventId,
      fullName: reg.fullName,
      agencyName: agencyRow[0]?.name || "Khách mời",
      attendeeTypeName: attendeeTypeSummary.name,
      attendeeTypeColorHex: attendeeTypeSummary.colorHex,
      avatarUrl: consentLcd ? reg.avatarUrl : null,
      checkedInAt: nowIso,
      checkedInPartySize: effectivePartySize,
      timestamp: Date.now(),
    };
    await broadcastLcdWelcome(welcomeMsg);

    checkinResult = {
      result: "SUCCESS",
      message: "Đăng ký tại quầy và check-in thành công",
      registrationId: reg.id,
      ticketCode,
      fullName: reg.fullName,
      phoneMasked: maskPhone(cleanPhone),
      agencyName: agencyRow[0]?.name || "Khách mời",
      attendeeType: attendeeTypeSummary,
      avatarUrl: consentLcd ? reg.avatarUrl : null,
      plannedGuestCount,
      actualGuestCount: effectiveActualGuests,
      checkedInPartySize: effectivePartySize,
      checkedInAt: nowIso,
    };
  }

  return {
    success: true,
    registrationId: reg.id,
    ticketCode,
    ticketUrl,
    checkinResult,
  };
}

/**
 * Generates the offline fallback list for receptionists when internet is down (§25.10, API #31).
 */
export async function getOfflineFallbackList(
  eventId: string,
  groupBy: "agency" | "slot" | "type" = "agency",
  tenantId?: string
): Promise<FallbackListResult | null> {
  const eventList = await db
    .select()
    .from(schema.events)
    .where(
      tenantId
        ? and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId))
        : eq(schema.events.id, eventId)
    )
    .limit(1);

  if (eventList.length === 0) return null;
  const event = eventList[0];

  const attendees = await db
    .select({
      reg: schema.registrations,
      agency: schema.agencies,
      attendeeType: schema.attendeeTypes,
      slot: schema.eventTimeSlots,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .leftJoin(schema.eventTimeSlots, eq(schema.registrations.timeSlotId, schema.eventTimeSlots.id))
    .where(
      and(
        eq(schema.registrations.eventId, eventId),
        sql`${schema.registrations.status} not in ('CANCELLED', 'REJECTED')`
      )
    )
    .orderBy(schema.registrations.fullName);

  const formattedAttendees: FallbackListAttendee[] = attendees.map((row) => ({
    id: row.reg.id,
    ticketCode: row.reg.ticketCode || "PCT-CHUA-CO",
    fullName: row.reg.fullName,
    phoneMasked: maskPhone(row.reg.phone),
    agencyName: row.agency?.name || "Chưa gán",
    attendeeTypeName: row.attendeeType?.name || "Khách",
    attendeeTypeColorHex: row.attendeeType?.colorHex || "#333",
    slotLabel: row.slot?.label || undefined,
    plannedGuestCount: row.reg.plannedGuestCount,
    status: row.reg.status,
    checkedInAt: row.reg.checkedInAt,
  }));

  // Group attendees
  const groupMap = new Map<string, { groupTitle: string; attendees: FallbackListAttendee[] }>();

  for (const att of formattedAttendees) {
    let key = "Tất cả";
    let title = "Tất cả người tham dự";

    if (groupBy === "agency") {
      key = att.agencyName;
      title = `Sàn / Đại lý: ${att.agencyName}`;
    } else if (groupBy === "slot") {
      key = att.slotLabel || "Không chọn khung";
      title = `Khung giờ: ${att.slotLabel || "Không chọn khung"}`;
    } else if (groupBy === "type") {
      key = att.attendeeTypeName;
      title = `Loại khách: ${att.attendeeTypeName}`;
    }

    if (!groupMap.has(key)) {
      groupMap.set(key, { groupTitle: title, attendees: [] });
    }
    groupMap.get(key)!.attendees.push(att);
  }

  const groups = Array.from(groupMap.entries()).map(([groupKey, data]) => ({
    groupKey,
    groupTitle: data.groupTitle,
    attendees: data.attendees,
  }));

  const startDate = new Date(event.startsAt);
  const eventDate = startDate.toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  return {
    eventId: event.id,
    eventName: event.name,
    eventDate,
    location: event.location,
    snapshotAt: new Date().toISOString(),
    totalAttendees: formattedAttendees.length,
    groupedBy: groupBy,
    groups,
  };
}
