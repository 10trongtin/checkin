import { eq, and, sql, desc, inArray, notInArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { isSelfServeTenant } from "@/lib/billing/plan-catalog";
import { trackServerEvent } from "@/lib/billing/tracking";
import * as schema from "@/db/schema";
import { verifyTicketSignature, signTicket } from "@/lib/ticket/crypto";
import { generateTicketCode } from "@/lib/ticket/code";
import { broadcastLcdWelcome, LcdWelcomeMessage } from "@/lib/lcd/events";
import { getSignedAvatarUrl } from "@/lib/storage";
import { dispatchDataPush } from "@/lib/integrations/push";
import { DEFAULT_CONSENT_TEXT_VERSION } from "@/lib/presets";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { getEffectiveEventCapacity } from "@/lib/saas/limits";
import {
  normalizePhone,
  normalizeAndValidateEmail,
  validateAndSanitizeCustomFields,
} from "@/lib/registration/validation";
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

  // 3. Direct ticket code (supports single or multi-segment prefixes, e.g. PCT-8K2F9A or PCT-MAU-ZQW7BE)
  if (/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/i.test(trimmed)) {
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
 * Generates a short-lived signed URL for consented avatar with strict 250ms timeout cap
 * so check-in response and LCD broadcast are never blocked by storage latency.
 */
async function resolveSignedAvatarFast(avatarUrl: string | null): Promise<string | null> {
  if (!avatarUrl) return null;
  return await Promise.race([
    getSignedAvatarUrl(avatarUrl, 300).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 250)),
  ]);
}

/**
 * Core check-in verification function (§7.3, §7.4, API #6).
 * Performs atomic check-in: exactly one winner when 2 receptionists scan concurrently.
 */
export async function verifyAndCheckIn(input: VerifyCheckinInput): Promise<VerifyCheckinResult> {
  const { payload, eventId, tenantId, checkedInBy, checkinMethod = "QR" } = input;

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
            eq(schema.registrations.tenantId, tenantId),
            sql`${schema.registrations.deletedAt} IS NULL`
          )
        : and(
            eq(schema.registrations.ticketCode, ticketCode),
            sql`${schema.registrations.deletedAt} IS NULL`
          )
    )
    .limit(1);

  if (regList.length === 0) {
    return { result: "INVALID", message: "Mã không hợp lệ" };
  }

  const { reg, event, agency, attendeeType } = regList[0];

  // If status is CANCELLED, REJECTED, or PENDING_APPROVAL
  if (reg.status === "CANCELLED" || reg.status === "REJECTED") {
    return { result: "INVALID", message: "Mã vé đã bị hủy hoặc từ chối" };
  }
  if (reg.status === "PENDING_APPROVAL") {
    return { result: "INVALID", message: "Đăng ký đang chờ duyệt, chưa có vé hợp lệ" };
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

  if (!input.ignoreExpiry && now > expiresAt) {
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
      receptionAvatarUrl: reg.avatarUrl,
      plannedGuestCount: reg.plannedGuestCount,
      checkedInPartySize: reg.checkedInPartySize ?? undefined,
      firstCheckedInAt: reg.checkedInAt,
      checkedInAt: reg.checkedInAt,
    };
  }

  // 6. Atomic check-in update: WHERE checkedInAt IS NULL (§7.3, §10.1, §25.6)
  // checkedInPartySize is computed automatically = 1 + plannedGuestCount
  const checkedInPartySize = 1 + (reg.plannedGuestCount ?? 0);
  const checkinTime = new Date().toISOString();

  const updateResult = await db
    .update(schema.registrations)
    .set({
      status: "CHECKED_IN",
      checkedInAt: checkinTime,
      checkedInBy: checkedInBy || null,
      checkinMethod,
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
      receptionAvatarUrl: reg.avatarUrl,
      firstCheckedInAt: updated[0]?.checkedInAt || checkinTime,
      checkedInAt: updated[0]?.checkedInAt || checkinTime,
    };
  }

  // 7. Avatar URL + fast direct signed URL for LCD display (§10.2, §25.9: shown when uploaded, NULL otherwise)
  const displayAvatar = reg.avatarUrl || null;
  const avatarSignedUrl = await resolveSignedAvatarFast(displayAvatar);

  // 8. Publish welcome event to LCD screen (§10.2)
  const welcomeMsg: LcdWelcomeMessage = {
    id: reg.id,
    registrationId: reg.id,
    eventId: reg.eventId,
    ticketCode: reg.ticketCode || null,
    fullName: reg.fullName,
    agencyName: agency?.name || "Khách mời",
    attendeeTypeName: attendeeTypeSummary.name,
    attendeeTypeColorHex: attendeeTypeSummary.colorHex,
    avatarUrl: displayAvatar,
    avatarSignedUrl,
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

  // 9b. GA4 first_checkin once per SELF_SERVE tenant (non-blocking, §5.5, P2-30)
  void triggerFirstCheckinAnalytics(reg.tenantId, reg.eventId);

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
    receptionAvatarUrl: reg.avatarUrl,
    plannedGuestCount: reg.plannedGuestCount,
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
    const { normalized } = normalizePhone(phone);
    const cleanPhone = normalized || phone.trim().replace(/\D/g, "");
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
      checkedInPartySize: reg.checkedInPartySize,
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
    avatarUrl = null,
    checkInNow = true,
    consents,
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

  const [tenantRow] = await db
    .select({ featureFlags: schema.tenants.featureFlags })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, event.tenantId))
    .limit(1);
  if (tenantRow && (tenantRow.featureFlags as any)?.walkInEnabled === false) {
    return {
      success: false,
      error: {
        code: "FEATURE_DISABLED",
        message:
          "Tính năng đăng ký tại quầy (Walk-in) đang tắt cho tổ chức này bởi Quản trị nền tảng",
      },
    };
  }

  const hasPrivacyConsent =
    consents === undefined ||
    (Array.isArray(consents) &&
      consents.some((c) => c?.purposeKey === "PRIVACY_POLICY" && c?.granted === true));
  if (!hasPrivacyConsent) {
    return {
      success: false,
      error: {
        code: "CONSENT_REQUIRED",
        message: "Khách cần đồng ý với Chính sách quyền riêng tư trước khi đăng ký tại quầy",
      },
    };
  }

  const phoneCheck = normalizePhone(phone);
  if (!phoneCheck.valid) {
    return {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Số điện thoại không hợp lệ (cần 10 chữ số bắt đầu bằng 0 hoặc +84)",
      },
    };
  }
  const cleanPhone = phoneCheck.normalized;

  let normalizedEmail = "";
  if (typeof email === "string" && email.trim().length > 0) {
    const emailCheck = normalizeAndValidateEmail(email);
    if (!emailCheck.valid) {
      return {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Địa chỉ email không hợp lệ",
        },
      };
    }
    normalizedEmail = emailCheck.normalized;
  }

  const safePlannedGuests = event.companionsEnabled
    ? Math.max(0, Math.min(10, Math.floor(plannedGuestCount || 0)))
    : 0;
  const partySize = 1 + safePlannedGuests;

  const cfResult = validateAndSanitizeCustomFields(
    (event as any).formConfig || {},
    customFields,
    true
  );
  if (!cfResult.valid) {
    return {
      success: false,
      error: { code: cfResult.code, message: cfResult.message },
    };
  }
  const sanitizedCustomFields = cfResult.sanitized;

  const rawAvatar = typeof avatarUrl === "string" ? avatarUrl.trim() : "";
  const sanitizedAvatarUrl =
    rawAvatar &&
    (rawAvatar.startsWith("/api/public/uploads/avatar") ||
      rawAvatar.startsWith("/api/uploads/avatar") ||
      rawAvatar.startsWith("https://") ||
      rawAvatar.startsWith("data:image/"))
      ? rawAvatar
      : null;

  // 1b. Duplicate phone check (§6.4, §6.5)
  const existingPhoneRegs = await db
    .select({ id: schema.registrations.id, status: schema.registrations.status })
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.eventId, eventId),
        eq(schema.registrations.phone, cleanPhone),
        notInArray(schema.registrations.status, ["CANCELLED", "REJECTED", "EXPIRED"])
      )
    );

  if (existingPhoneRegs.length > 0) {
    if (!event.allowDuplicatePhone) {
      return {
        success: false,
        error: {
          code: "DUPLICATE_PHONE",
          message: "Số điện thoại này đã đăng ký cho sự kiện",
        },
      };
    }
    if (existingPhoneRegs.length >= 3) {
      return {
        success: false,
        error: {
          code: "PHONE_REGISTRATION_LIMIT",
          message: "Số điện thoại này đã đạt tối đa 3 lần đăng ký cho sự kiện này.",
        },
      };
    }
  }

  // 1c. Validate Agency, AttendeeType (within tenant), and optional TimeSlot (within event)
  const [agencyRows, typeRows, slotRows] = await Promise.all([
    db
      .select()
      .from(schema.agencies)
      .where(and(eq(schema.agencies.id, agencyId), eq(schema.agencies.tenantId, event.tenantId)))
      .limit(1),
    db
      .select()
      .from(schema.attendeeTypes)
      .where(
        and(
          eq(schema.attendeeTypes.id, attendeeTypeId),
          eq(schema.attendeeTypes.tenantId, event.tenantId)
        )
      )
      .limit(1),
    timeSlotId
      ? db
          .select()
          .from(schema.eventTimeSlots)
          .where(
            and(
              eq(schema.eventTimeSlots.id, timeSlotId),
              eq(schema.eventTimeSlots.eventId, event.id)
            )
          )
          .limit(1)
      : Promise.resolve([]),
  ]);

  const agencyRow = agencyRows[0];
  const typeRow = typeRows[0];
  const slotRow = slotRows[0];

  if (!agencyRow) {
    return {
      success: false,
      error: { code: "INVALID_AGENCY", message: "Sàn / Đại lý không hợp lệ" },
    };
  }
  if (!typeRow) {
    return {
      success: false,
      error: { code: "INVALID_ATTENDEE_TYPE", message: "Loại người tham dự không hợp lệ" },
    };
  }
  if (timeSlotId && !slotRow) {
    return {
      success: false,
      error: { code: "INVALID_TIME_SLOT", message: "Khung giờ không hợp lệ" },
    };
  }

  // 2. 4-Tier Capacity Check (§25.5) unless overridden
  if (!forceOverCapacity) {
    const activeStatuses = ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"] as const;

    // Tier 1: Overall Event Capacity
    const effectiveCap = await getEffectiveEventCapacity(event.tenantId, event.capacity, eventId);
    if (effectiveCap !== null && effectiveCap !== undefined) {
      const currentEventGuests = await db
        .select({
          total: sql<number>`coalesce(sum(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.eventId, eventId),
            inArray(schema.registrations.status, [...activeStatuses])
          )
        );

      if ((currentEventGuests[0]?.total || 0) + partySize > effectiveCap) {
        return {
          success: false,
          error: {
            code: "EVENT_FULL",
            message: "Sự kiện đã hết chỗ. Cần xác nhận vượt sức chứa để đăng ký tại quầy.",
          },
        };
      }
    }

    // Tier 2: Time Slot Capacity
    if (slotRow && slotRow.capacity !== null) {
      const currentSlotGuests = await db
        .select({
          total: sql<number>`coalesce(sum(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.timeSlotId, slotRow.id),
            inArray(schema.registrations.status, [...activeStatuses])
          )
        );

      if ((currentSlotGuests[0]?.total || 0) + partySize > slotRow.capacity) {
        return {
          success: false,
          error: {
            code: "SLOT_FULL",
            message: "Khung giờ đã chọn đã hết chỗ. Cần xác nhận vượt sức chứa để đăng ký tại quầy.",
          },
        };
      }
    }

    // Tier 3: Agency Quota
    if (agencyRow.quota !== null) {
      const currentAgencyRegs = await db
        .select({
          total: sql<number>`count(*)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.agencyId, agencyRow.id),
            inArray(schema.registrations.status, [...activeStatuses])
          )
        );

      if ((currentAgencyRegs[0]?.total || 0) + 1 > agencyRow.quota) {
        return {
          success: false,
          error: {
            code: "AGENCY_QUOTA_FULL",
            message: "Sàn / Đại lý đã đủ hạn mức đăng ký. Cần xác nhận vượt sức chứa để tiếp tục.",
          },
        };
      }
    }

    // Tier 4: Attendee Type Quota
    if (typeRow.quota !== null) {
      const currentTypeRegs = await db
        .select({
          total: sql<number>`count(*)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.attendeeTypeId, typeRow.id),
            inArray(schema.registrations.status, [...activeStatuses])
          )
        );

      if ((currentTypeRegs[0]?.total || 0) + 1 > typeRow.quota) {
        return {
          success: false,
          error: {
            code: "TYPE_QUOTA_FULL",
            message: "Loại người tham dự đã đủ hạn mức. Cần xác nhận vượt sức chứa để tiếp tục.",
          },
        };
      }
    }
  } else {
    const cleanReason = typeof overrideReason === "string" ? overrideReason.trim() : "";
    if (!cleanReason) {
      return {
        success: false,
        error: {
          code: "OVERRIDE_REASON_REQUIRED",
          message: "Vui lòng nhập lý do khi vượt sức chứa",
        },
      };
    }

    // Record override audit log (§25.6)
    await db.insert(schema.auditLogs).values({
      tenantId: event.tenantId,
      actorUserId: checkedInBy || null,
      action: "registration.walk_in.over_capacity_override",
      entityType: "registration",
      detail: { eventId, fullName, cleanPhone, overrideReason: cleanReason },
    });
  }

  // 3. Generate ticket code + signature
  const ticketCode = generateTicketCode(event.ticketPrefix || "PCT");
  const signature = signTicket(ticketCode, event.id);

  const initialStatus = checkInNow ? "CHECKED_IN" : "REGISTERED";
  const nowIso = new Date().toISOString();
  const effectivePartySize = 1 + safePlannedGuests;

  const insertedReg = await db
    .insert(schema.registrations)
    .values({
      tenantId: event.tenantId,
      eventId: event.id,
      agencyId: agencyRow.id,
      attendeeTypeId: typeRow.id,
      timeSlotId: slotRow?.id || null,
      fullName: fullName.trim(),
      phone: cleanPhone,
      email: normalizedEmail,
      avatarUrl: sanitizedAvatarUrl,
      plannedGuestCount: safePlannedGuests,
      checkedInPartySize: checkInNow ? effectivePartySize : null,
      registrationSource: "WALK_IN",
      ticketCode,
      ticketSignature: signature,
      status: initialStatus,
      checkedInAt: checkInNow ? nowIso : null,
      checkedInBy: checkInNow ? checkedInBy || null : null,
      checkinMethod: checkInNow ? "ADMIN" : null,
      customFields: sanitizedCustomFields,
    })
    .returning();

  const reg = insertedReg[0];

  // 4. Save single privacy policy consent (§25.9, GÓI U5)
  const rawConsentConfig = ((event as any).consentConfig || {}) as Record<string, any>;
  const textVersion =
    typeof rawConsentConfig.textVersion === "string" && rawConsentConfig.textVersion.trim()
      ? rawConsentConfig.textVersion.trim()
      : DEFAULT_CONSENT_TEXT_VERSION;
  await db.insert(schema.registrationConsents).values({
    tenantId: event.tenantId,
    registrationId: reg.id,
    purposeKey: "PRIVACY_POLICY",
    granted: true,
    textVersion,
    textHash: "hash-walk-in",
    source: "WALK_IN",
  });

  // 4b. Enqueue background jobs (§25.6, §25.8): render invitation, email (only if given), webhook CREATED
  const walkInJobs: Array<{
    tenantId: string;
    type: "RENDER_INVITATION" | "SEND_EMAIL" | "PUSH_REGISTRATION";
    payload: Record<string, any>;
    dedupeKey: string;
    status: "QUEUED";
    attempts: number;
  }> = [
    {
      tenantId: event.tenantId,
      type: "RENDER_INVITATION",
      payload: {
        registrationId: reg.id,
        eventId: event.id,
        tenantId: event.tenantId,
      },
      dedupeKey: `render:${reg.id}`,
      status: "QUEUED",
      attempts: 0,
    },
    {
      tenantId: event.tenantId,
      type: "PUSH_REGISTRATION",
      payload: {
        eventId: event.id,
        tenantId: event.tenantId,
        registrationId: reg.id,
        eventKind: "REGISTRATION_CREATED",
        dedupeKey: `push:created:${reg.id}`,
      },
      dedupeKey: `push:created:${reg.id}`,
      status: "QUEUED",
      attempts: 0,
    },
  ];

  if (normalizedEmail) {
    const [queuedEmailLog] = await db
      .insert(schema.emailLogs)
      .values({
        tenantId: event.tenantId,
        registrationId: reg.id,
        eventId: event.id,
        type: "INVITATION",
        toEmail: normalizedEmail,
        subject: `Thiệp mời: ${event.name} — Mã vé ${ticketCode}`,
        status: "QUEUED",
        sentBy: "SYSTEM",
      })
      .returning({ id: schema.emailLogs.id });

    walkInJobs.push({
      tenantId: event.tenantId,
      type: "SEND_EMAIL",
      payload: {
        registrationId: reg.id,
        type: "INVITATION",
        sentBy: "SYSTEM",
        emailLogId: queuedEmailLog.id,
      },
      dedupeKey: `email_invitation:${reg.id}`,
      status: "QUEUED",
      attempts: 0,
    });
  }

  await db.insert(schema.jobs).values(walkInJobs).onConflictDoNothing();

  const effectiveDomain = await getEffectiveEventDomainInfo(event.id, event.slug);
  const ticketUrl = `${effectiveDomain.baseUrl}/t/${ticketCode}`;

  let checkinResult: VerifyCheckinResult | undefined;
  if (checkInNow) {
    const attendeeTypeSummary: AttendeeTypeSummary = {
      id: typeRow.id,
      code: typeRow.code,
      name: typeRow.name,
      colorHex: typeRow.colorHex,
      receptionNote: typeRow.receptionNote,
    };

    const displayAvatar = reg.avatarUrl || null;
    const avatarSignedUrl = await resolveSignedAvatarFast(displayAvatar);

    const welcomeMsg: LcdWelcomeMessage = {
      id: reg.id,
      registrationId: reg.id,
      eventId: reg.eventId,
      ticketCode,
      fullName: reg.fullName,
      agencyName: agencyRow.name || "Khách mời",
      attendeeTypeName: attendeeTypeSummary.name,
      attendeeTypeColorHex: attendeeTypeSummary.colorHex,
      avatarUrl: displayAvatar,
      avatarSignedUrl,
      checkedInAt: nowIso,
      checkedInPartySize: effectivePartySize,
      timestamp: Date.now(),
    };
    await broadcastLcdWelcome(welcomeMsg);

    dispatchDataPush({
      eventId: reg.eventId,
      tenantId: reg.tenantId,
      registrationId: reg.id,
      eventKind: "CHECKED_IN",
      dedupeKey: `push:${reg.id}:CHECKED_IN`,
    }).catch((err: any) => {
      console.error("Failed to push CHECKED_IN integration for walk-in:", err);
    });

    void triggerFirstCheckinAnalytics(reg.tenantId, reg.eventId);

    checkinResult = {
      result: "SUCCESS",
      message: "Đăng ký tại quầy và check-in thành công",
      registrationId: reg.id,
      ticketCode,
      fullName: reg.fullName,
      phoneMasked: maskPhone(cleanPhone),
      agencyName: agencyRow.name || "Khách mời",
      attendeeType: attendeeTypeSummary,
      avatarUrl: displayAvatar,
      receptionAvatarUrl: reg.avatarUrl,
      plannedGuestCount: safePlannedGuests,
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

/**
 * Fires GA4 Measurement Protocol `first_checkin` once per SELF_SERVE tenant (non-blocking, §5.5, P2-30).
 */
async function triggerFirstCheckinAnalytics(tenantId: string, eventId: string): Promise<void> {
  try {
    const [[tenantRow], [checkedRow], [eventRow]] = await Promise.all([
      db
        .select({
          plan: schema.tenants.plan,
          registrationSource: schema.tenants.registrationSource,
        })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, tenantId))
        .limit(1),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.tenantId, tenantId),
            eq(schema.registrations.status, "CHECKED_IN")
          )
        ),
      db
        .select({ presetKey: schema.events.presetKey })
        .from(schema.events)
        .where(eq(schema.events.id, eventId))
        .limit(1),
    ]);

    if (
      tenantRow &&
      isSelfServeTenant({ ...tenantRow, hasPaidSubscription: false }) &&
      Number(checkedRow?.count ?? 0) === 1
    ) {
      await trackServerEvent({
        name: "first_checkin",
        clientId: tenantId,
        params: { event_kind: eventRow?.presetKey || "EVENT" },
      });
    }
  } catch {
    // Non-fatal analytics hook
  }
}
