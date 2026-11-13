import { eq, and, notInArray, sql, inArray } from "drizzle-orm";
import { db, withTenantContext } from "@/lib/db";
import * as schema from "@/db/schema";
import { generateTicketCode } from "@/lib/ticket/code";
import { signTicket } from "@/lib/ticket/crypto";
import { resolveEventTemplateKey } from "@/lib/ticket/render-service";
import { getEffectiveEventCapacity } from "@/lib/saas/limits";
import {
  RegistrationInput,
  PublicEventData,
  RegistrationSubmitResult,
  ResolvedBranding,
  PublicConsentPurpose,
} from "./types";
import {
  normalizePhone,
  normalizeAndValidateEmail,
  stripHtml,
  maskFullName,
  hashConsentText,
} from "./validation";

const DEFAULT_BRANDING: ResolvedBranding = {
  logoUrl: null,
  primaryColor: "#0A2969", // Picity Navy (§19.3)
  secondaryColor: "#00D2D3", // Picity Cyan
  fontKey: "be-vietnam-pro",
};

/**
 * Resolves branding according to hierarchy (§19.3):
 * event.brandOverride -> tenant.brandConfig -> system default
 */
export function resolveBranding(
  brandOverride?: any,
  tenantBrandConfig?: any
): ResolvedBranding {
  const brand = { ...DEFAULT_BRANDING };

  if (tenantBrandConfig && typeof tenantBrandConfig === "object") {
    if (tenantBrandConfig.logoUrl) brand.logoUrl = tenantBrandConfig.logoUrl;
    if (tenantBrandConfig.primaryColor) brand.primaryColor = tenantBrandConfig.primaryColor;
    if (tenantBrandConfig.secondaryColor) brand.secondaryColor = tenantBrandConfig.secondaryColor;
    if (tenantBrandConfig.fontKey) brand.fontKey = tenantBrandConfig.fontKey;
  }

  if (brandOverride && typeof brandOverride === "object") {
    if (brandOverride.logoUrl) brand.logoUrl = brandOverride.logoUrl;
    if (brandOverride.primaryColor) brand.primaryColor = brandOverride.primaryColor;
    if (brandOverride.secondaryColor) brand.secondaryColor = brandOverride.secondaryColor;
    if (brandOverride.fontKey) brand.fontKey = brandOverride.fontKey;
  }

  return brand;
}

/**
 * Retrieves public event data for landing and registration form (API #1).
 */
export async function getPublicEventData(slug: string): Promise<PublicEventData | null> {
  const cleanSlug = slug.trim().toLowerCase();

  const eventList = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.slug, cleanSlug))
    .limit(1);

  if (eventList.length === 0) {
    return null;
  }

  const event = eventList[0];

  // Fetch tenant for branding resolution
  const tenantList = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, event.tenantId))
    .limit(1);

  const tenant = tenantList[0];
  const branding = resolveBranding(event.brandOverride, tenant?.brandConfig);

  // Fetch active agencies for this event
  const agencyList = await db
    .select({
      id: schema.agencies.id,
      name: schema.agencies.name,
    })
    .from(schema.agencies)
    .where(
      and(
        eq(schema.agencies.eventId, event.id),
        eq(schema.agencies.isActive, true)
      )
    )
    .orderBy(schema.agencies.sortOrder);

  // Fetch active attendee types permitted for public selection (§25.2)
  const attendeeTypeList = await db
    .select({
      id: schema.attendeeTypes.id,
      code: schema.attendeeTypes.code,
      name: schema.attendeeTypes.name,
      colorHex: schema.attendeeTypes.colorHex,
    })
    .from(schema.attendeeTypes)
    .where(
      and(
        eq(schema.attendeeTypes.eventId, event.id),
        eq(schema.attendeeTypes.isActive, true),
        eq(schema.attendeeTypes.publicSelectable, true)
      )
    )
    .orderBy(schema.attendeeTypes.sortOrder);

  // Calculate overall capacity left
  let capacityLeft: number | null = null;
  if (event.capacity !== null && event.capacity !== undefined) {
    const bookedQuery = await db
      .select({
        totalPeople: sql<number>`COALESCE(SUM(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.eventId, event.id),
          inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
        )
      );

    const booked = bookedQuery[0]?.totalPeople || 0;
    capacityLeft = Math.max(0, event.capacity - booked);
  }

  // Fetch time slots if enabled (§25.3)
  const timeSlots: PublicEventData["timeSlots"] = [];
  if (event.slotsEnabled) {
    const slots = await db
      .select()
      .from(schema.eventTimeSlots)
      .where(
        and(
          eq(schema.eventTimeSlots.eventId, event.id),
          eq(schema.eventTimeSlots.isActive, true)
        )
      )
      .orderBy(schema.eventTimeSlots.sortOrder);

    for (const slot of slots) {
      let slotCapacityLeft: number | null = null;
      if (slot.capacity !== null && slot.capacity !== undefined) {
        const slotBookedQuery = await db
          .select({
            totalPeople: sql<number>`COALESCE(SUM(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
          })
          .from(schema.registrations)
          .where(
            and(
              eq(schema.registrations.timeSlotId, slot.id),
              inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
            )
          );
        const slotBooked = slotBookedQuery[0]?.totalPeople || 0;
        slotCapacityLeft = Math.max(0, slot.capacity - slotBooked);
      }

      timeSlots.push({
        id: slot.id,
        label: slot.label,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        capacityLeft: slotCapacityLeft,
      });
    }
  }

  // Resolve consent purposes (§25.9)
  const consentPurposes: PublicConsentPurpose[] = [];
  const rawConsentConfig = (event.consentConfig as any) || {};
  const textVersion = rawConsentConfig.textVersion || "v1.0";

  const defaultPurposes: PublicConsentPurpose[] = [
    {
      key: "EVENT_PROCESSING",
      label: "Xử lý dữ liệu tổ chức sự kiện",
      required: true,
      text: "Đồng ý xử lý họ tên, SĐT, email, ảnh để tạo vé, gửi thiệp, nhắc lịch và check-in.",
      textVersion,
    },
    {
      key: "LCD_DISPLAY",
      label: "Hiển thị màn hình chào LCD",
      required: false,
      text: "Đồng ý hiển thị họ tên và ảnh đại diện trên màn hình chào đón khi check-in tại sự kiện.",
      textVersion,
    },
    {
      key: "MARKETING",
      label: "Nhận thông tin & ưu đãi",
      required: false,
      text: "Đồng ý nhận thông tin về các sự kiện và ưu đãi liên quan từ ban tổ chức.",
      textVersion,
    },
  ];

  if (Array.isArray(rawConsentConfig.purposes) && rawConsentConfig.purposes.length > 0) {
    for (const def of defaultPurposes) {
      const configured = rawConsentConfig.purposes.find(
        (p: any) => (p.purposeKey || p.key) === def.key
      );
      if (configured) {
        consentPurposes.push({
          key: def.key,
          label: configured.label || def.label,
          required: configured.required ?? def.required,
          text: configured.text || def.text,
          textVersion,
        });
      } else {
        consentPurposes.push(def);
      }
    }
  } else {
    consentPurposes.push(...defaultPurposes);
  }

  const rawEmbedConfig = (event.embedConfig as any) || {};
  const embedConfig = {
    enabled: Boolean(rawEmbedConfig.enabled),
    allowedOrigins: Array.isArray(rawEmbedConfig.allowedOrigins)
      ? rawEmbedConfig.allowedOrigins
      : [],
  };

  const invitationTemplateKey = await resolveEventTemplateKey(event.invitationConfig);

  return {
    tenantId: event.tenantId,
    tenantStatus: (tenant?.status as "ACTIVE" | "SUSPENDED") || "ACTIVE",
    event: {
      id: event.id,
      name: event.name,
      slug: event.slug,
      description: event.description,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      location: event.location,
      coverImageUrl: event.coverImageUrl,
      capacityLeft,
      status: event.status,
      registrationDeadline: event.registrationDeadline,
    },
    formConfig: (event.formConfig as Record<string, any>) || {},
    agencies: agencyList,
    attendeeTypes: attendeeTypeList,
    timeSlots,
    registrationMode: event.registrationMode,
    companionsEnabled: event.companionsEnabled,
    slotsEnabled: event.slotsEnabled,
    consentPurposes,
    landingConfig: (event.landingConfig as Record<string, any>) || {},
    branding,
    invitationTemplateKey,
    embedConfig,
  };
}

/**
 * Checks phone against invite list entries for INVITE_ONLY mode (API #25, §25.4).
 */
export async function checkInvitePhone(slug: string, rawPhone: string) {
  const { valid, normalized } = normalizePhone(rawPhone);
  if (!valid) {
    return { invited: false, message: "Số điện thoại chưa đúng định dạng" };
  }

  const eventList = await db
    .select({ id: schema.events.id, tenantId: schema.events.tenantId })
    .from(schema.events)
    .where(eq(schema.events.slug, slug.trim().toLowerCase()))
    .limit(1);

  if (eventList.length === 0) {
    return { invited: false, message: "Sự kiện không tồn tại" };
  }

  const event = eventList[0];

  const [tenantRow] = await db
    .select({ status: schema.tenants.status })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, event.tenantId))
    .limit(1);

  if (!tenantRow || tenantRow.status === "SUSPENDED") {
    return { invited: false, suspended: true, message: "Tạm dừng" };
  }

  const inviteEntries = await db
    .select()
    .from(schema.inviteListEntries)
    .where(
      and(
        eq(schema.inviteListEntries.eventId, event.id),
        eq(schema.inviteListEntries.phone, normalized),
        eq(schema.inviteListEntries.status, "INVITED")
      )
    )
    .limit(1);

  if (inviteEntries.length === 0) {
    return {
      invited: false,
      message: "Thông tin chưa có trong danh sách khách mời của sự kiện, vui lòng liên hệ BTC",
    };
  }

  const entry = inviteEntries[0];
  return {
    invited: true,
    entry: {
      id: entry.id,
      fullName: entry.fullName,
      agencyId: entry.agencyId,
      attendeeTypeId: entry.attendeeTypeId,
      timeSlotId: entry.timeSlotId,
    },
  };
}

/**
 * Atomic Registration Routine (§6, §25.2-§25.5, §25.9)
 * Executes inside withTenantContext for defense-in-depth isolation.
 */
export async function registerAttendee(
  slug: string,
  input: RegistrationInput,
  options?: { isWalkIn?: boolean; skipApproval?: boolean; isTest?: boolean }
): Promise<RegistrationSubmitResult> {
  const cleanSlug = slug.trim().toLowerCase();

  // Find event first to obtain tenantId
  const initialEventQuery = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.slug, cleanSlug))
    .limit(1);

  if (initialEventQuery.length === 0) {
    return {
      success: false,
      statusCode: 404,
      code: "EVENT_NOT_FOUND",
      message: "Sự kiện không tồn tại",
    };
  }

  const initialEvent = initialEventQuery[0];
  const tenantId = initialEvent.tenantId;

  const [tenantStatusRow] = await db
    .select({ status: schema.tenants.status })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenantStatusRow || tenantStatusRow.status === "SUSPENDED") {
    return {
      success: false,
      statusCode: 403,
      code: "TENANT_SUSPENDED",
      message: "Tạm dừng",
    };
  }

  // Resolve plan capacity BEFORE opening transaction/withTenantContext to prevent pg.Pool self-deadlock under concurrency
  const effectiveCap = await getEffectiveEventCapacity(tenantId, initialEvent.capacity);

  // Run inside isolated tenant context (§9.2, §17.3)
  return await withTenantContext(tenantId, async (tx) => {
    // 1. Lock and retrieve current event record
    const eventQuery = await tx
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, initialEvent.id))
      .for("update")
      .limit(1);

    const event = eventQuery[0];

    // Status and deadline check (§6.2, §6.6)
    if (!options?.isWalkIn && !options?.isTest) {
      if (event.status !== "OPEN") {
        return {
          success: false,
          statusCode: 400,
          code: "EVENT_NOT_OPEN",
          message: "Sự kiện chưa mở hoặc đã đóng đăng ký",
        };
      }

      const now = new Date();
      const deadline = new Date(event.registrationDeadline);
      if (now.getTime() > deadline.getTime()) {
        return {
          success: false,
          statusCode: 400,
          code: "REGISTRATION_CLOSED",
          message: "Đã qua thời hạn đăng ký sự kiện",
        };
      }
    }

    // 2. Anti-spam check (§6.4)
    if (input.honeypot && input.honeypot.trim().length > 0) {
      return {
        success: false,
        statusCode: 400,
        code: "SPAM_DETECTED",
        message: "Yêu cầu bị từ chối do vi phạm quy tắc chống spam",
      };
    }

    if (input.formStartedAt) {
      const elapsedSeconds = (Date.now() - input.formStartedAt) / 1000;
      if (elapsedSeconds < 2) {
        return {
          success: false,
          statusCode: 400,
          code: "SUBMITTED_TOO_FAST",
          message: "Thao tác quá nhanh, vui lòng thử lại sau vài giây",
        };
      }
    }

    // 3. Field validation (§6.1)
    const fieldErrors: Record<string, string> = {};

    const cleanFullName = stripHtml(input.fullName || "");
    if (!cleanFullName || cleanFullName.length < 2 || cleanFullName.length > 80) {
      fieldErrors.fullName = "Họ và tên phải từ 2 đến 80 ký tự";
    }

    const phoneValidation = normalizePhone(input.phone || "");
    if (!phoneValidation.valid) {
      fieldErrors.phone = "Số điện thoại chưa đúng định dạng";
    }

    const emailValidation = normalizeAndValidateEmail(input.email || "");
    if (!options?.isWalkIn && !emailValidation.valid) {
      fieldErrors.email = "Email chưa đúng định dạng";
    }

    // Validate Agency
    if (!input.agencyId) {
      fieldErrors.agencyId = "Vui lòng chọn Sàn / Đại lý";
    } else {
      const agency = await tx
        .select()
        .from(schema.agencies)
        .where(
          and(
            eq(schema.agencies.id, input.agencyId),
            eq(schema.agencies.eventId, event.id),
            eq(schema.agencies.isActive, true)
          )
        )
        .limit(1);

      if (agency.length === 0) {
        fieldErrors.agencyId = "Sàn / Đại lý được chọn không hợp lệ";
      }
    }

    // Validate Attendee Type
    let attendeeTypeRow: typeof schema.attendeeTypes.$inferSelect | null = null;
    if (!input.attendeeTypeId) {
      fieldErrors.attendeeTypeId = "Vui lòng chọn loại người tham dự";
    } else {
      const typeList = await tx
        .select()
        .from(schema.attendeeTypes)
        .where(
          and(
            eq(schema.attendeeTypes.id, input.attendeeTypeId),
            eq(schema.attendeeTypes.eventId, event.id),
            eq(schema.attendeeTypes.isActive, true)
          )
        )
        .limit(1);

      if (typeList.length === 0) {
        fieldErrors.attendeeTypeId = "Loại người tham dự không tồn tại";
      } else {
        attendeeTypeRow = typeList[0];
        if (!options?.isWalkIn && !attendeeTypeRow.publicSelectable) {
          fieldErrors.attendeeTypeId = "Loại người tham dự này không được phép tự chọn";
        }
      }
    }

    // Validate Time Slot
    let timeSlotRow: typeof schema.eventTimeSlots.$inferSelect | null = null;
    if (event.slotsEnabled) {
      if (!input.timeSlotId) {
        fieldErrors.timeSlotId = "Vui lòng chọn khung giờ tham dự";
      } else {
        const slotList = await tx
          .select()
          .from(schema.eventTimeSlots)
          .where(
            and(
              eq(schema.eventTimeSlots.id, input.timeSlotId),
              eq(schema.eventTimeSlots.eventId, event.id),
              eq(schema.eventTimeSlots.isActive, true)
            )
          )
          .limit(1);

        if (slotList.length === 0) {
          fieldErrors.timeSlotId = "Khung giờ tham dự không tồn tại";
        } else {
          timeSlotRow = slotList[0];
        }
      }
    }

    // Validate Planned Guest Count (0-10, §25.6)
    let plannedGuestCount = 0;
    if (event.companionsEnabled) {
      const parsed = Number(input.plannedGuestCount);
      if (isNaN(parsed) || parsed < 0 || parsed > 10) {
        fieldErrors.plannedGuestCount = "Số người đi cùng từ 0 đến 10";
      } else {
        plannedGuestCount = Math.floor(parsed);
      }
    }

    // Validate Mandatory Consent (§25.9)
    const eventProcessingConsent = input.consents?.find(
      (c) => c.purposeKey === "EVENT_PROCESSING"
    );
    if (!eventProcessingConsent || eventProcessingConsent.granted !== true) {
      return {
        success: false,
        statusCode: 422,
        code: "CONSENT_REQUIRED",
        message: "Vui lòng đồng ý mục đích xử lý dữ liệu tổ chức sự kiện",
      };
    }

    if (Object.keys(fieldErrors).length > 0) {
      return {
        success: false,
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: "Thông tin đăng ký chưa hợp lệ",
        fields: fieldErrors,
      };
    }

    const normalizedPhone = phoneValidation.normalized;
    const normalizedEmail = emailValidation.valid ? emailValidation.normalized : (input.email || "");

    // 4. Duplicate Phone Check (§6.5)
    const existingRegistration = await tx
      .select()
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.eventId, event.id),
          eq(schema.registrations.phone, normalizedPhone),
          notInArray(schema.registrations.status, ["CANCELLED", "REJECTED", "EXPIRED"])
        )
      )
      .limit(1);

    if (existingRegistration.length > 0) {
      const existing = existingRegistration[0];
      const hasTicket =
        (existing.status === "REGISTERED" || existing.status === "CHECKED_IN") &&
        Boolean(existing.ticketCode);

      return {
        success: false,
        statusCode: 409,
        code: "DUPLICATE_PHONE",
        message: "Số điện thoại này đã đăng ký cho sự kiện",
        existing: {
          maskedFullName: maskFullName(existing.fullName),
          status: existing.status,
          ticketCode: hasTicket ? existing.ticketCode : null,
          existingTicketUrl: hasTicket ? `/t/${existing.ticketCode}` : null,
        },
      };
    }

    // 5. Check Invite List for INVITE_ONLY Mode (§25.4)
    let matchedInviteEntryId: string | null = null;
    if (event.registrationMode === "INVITE_ONLY" && !options?.isWalkIn) {
      const inviteEntries = await tx
        .select()
        .from(schema.inviteListEntries)
        .where(
          and(
            eq(schema.inviteListEntries.eventId, event.id),
            eq(schema.inviteListEntries.phone, normalizedPhone),
            eq(schema.inviteListEntries.status, "INVITED")
          )
        )
        .limit(1);

      if (inviteEntries.length === 0) {
        return {
          success: false,
          statusCode: 422,
          code: "NOT_INVITED",
          message: "Thông tin chưa có trong danh sách khách mời của sự kiện, vui lòng liên hệ BTC",
        };
      }

      matchedInviteEntryId = inviteEntries[0].id;
    }

    // 6. 4-Tier Atomic Capacity Check (§25.5)
    const partySize = 1 + plannedGuestCount;

    // Tier 1: Overall Event Capacity (counts persons: 1 + plannedGuestCount)
    // §17.9: Respects effective capacity = min(event.capacity, planLimit)
    if (effectiveCap !== null && effectiveCap !== undefined) {
      const eventPeopleQuery = await tx
        .select({
          totalPeople: sql<number>`COALESCE(SUM(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.eventId, event.id),
            inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
          )
        );

      const currentEventPeople = eventPeopleQuery[0]?.totalPeople || 0;
      if (currentEventPeople + partySize > effectiveCap) {
        return {
          success: false,
          statusCode: 409,
          code: "EVENT_FULL",
          message: "Đã đủ số lượng đăng ký cho sự kiện",
        };
      }
    }

    // Tier 2: Time Slot Capacity (counts persons)
    if (event.slotsEnabled && timeSlotRow && timeSlotRow.capacity !== null) {
      const slotPeopleQuery = await tx
        .select({
          totalPeople: sql<number>`COALESCE(SUM(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.timeSlotId, timeSlotRow.id),
            inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
          )
        );

      const currentSlotPeople = slotPeopleQuery[0]?.totalPeople || 0;
      if (currentSlotPeople + partySize > timeSlotRow.capacity) {
        return {
          success: false,
          statusCode: 409,
          code: "SLOT_FULL",
          message: "Khung giờ đã chọn đã đủ chỗ",
        };
      }
    }

    // Tier 3: Agency Quota (counts registrations)
    const agencyRecord = (
      await tx
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.id, input.agencyId))
        .limit(1)
    )[0];

    if (agencyRecord && agencyRecord.quota !== null) {
      const agencyRegsQuery = await tx
        .select({
          totalRegs: sql<number>`COUNT(*)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.agencyId, agencyRecord.id),
            inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
          )
        );

      const currentAgencyRegs = agencyRegsQuery[0]?.totalRegs || 0;
      if (currentAgencyRegs + 1 > agencyRecord.quota) {
        return {
          success: false,
          statusCode: 409,
          code: "AGENCY_QUOTA_FULL",
          message: "Sàn / Đại lý đã đủ hạn mức đăng ký",
        };
      }
    }

    // Tier 4: Attendee Type Quota (counts registrations)
    if (attendeeTypeRow && attendeeTypeRow.quota !== null) {
      const typeRegsQuery = await tx
        .select({
          totalRegs: sql<number>`COUNT(*)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.attendeeTypeId, attendeeTypeRow.id),
            inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
          )
        );

      const currentTypeRegs = typeRegsQuery[0]?.totalRegs || 0;
      if (currentTypeRegs + 1 > attendeeTypeRow.quota) {
        return {
          success: false,
          statusCode: 409,
          code: "TYPE_QUOTA_FULL",
          message: "Loại người tham dự đã đủ hạn mức",
        };
      }
    }

    // 7. Determine Registration Status (§25.4)
    let registrationStatus: "REGISTERED" | "PENDING_APPROVAL" = "REGISTERED";
    if (options?.isWalkIn || options?.skipApproval) {
      registrationStatus = "REGISTERED";
    } else if (event.registrationMode === "OPEN") {
      registrationStatus = "REGISTERED";
    } else {
      registrationStatus = "PENDING_APPROVAL";
    }

    // 8. Generate Ticket Code & Signature if REGISTERED
    let ticketCode: string | null = null;
    let ticketSignature: string | null = null;
    let invitationImageUrl: string | null = null;

    if (registrationStatus === "REGISTERED") {
      const prefix = event.ticketPrefix || "PCT";
      let uniqueCodeFound = false;

      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateTicketCode(prefix);
        const existingCode = await tx
          .select({ id: schema.registrations.id })
          .from(schema.registrations)
          .where(eq(schema.registrations.ticketCode, candidate))
          .limit(1);

        if (existingCode.length === 0) {
          ticketCode = candidate;
          uniqueCodeFound = true;
          break;
        }
      }

      if (!uniqueCodeFound || !ticketCode) {
        return {
          success: false,
          statusCode: 500,
          code: "TICKET_CODE_GENERATION_FAILED",
          message: "Lỗi hệ thống khi sinh mã vé, vui lòng thử lại",
        };
      }

      ticketSignature = signTicket(ticketCode, event.id);
      invitationImageUrl = `/api/public/tickets/${ticketCode}/image`;
    }

    // 9. Insert Registration Record
    const insertedRegs = await tx
      .insert(schema.registrations)
      .values({
        tenantId: event.tenantId,
        eventId: event.id,
        agencyId: input.agencyId,
        attendeeTypeId: input.attendeeTypeId,
        timeSlotId: event.slotsEnabled ? input.timeSlotId : null,
        fullName: cleanFullName,
        phone: normalizedPhone,
        email: normalizedEmail,
        avatarUrl: input.avatarUrl || null,
        customFields: input.customFields || {},
        status: registrationStatus,
        plannedGuestCount,
        registrationSource: options?.isWalkIn ? "WALK_IN" : "PUBLIC",
        inviteEntryId: matchedInviteEntryId,
        ticketCode,
        ticketSignature,
        ticketVersion: 1,
        invitationImageUrl,
        sourceIp: input.sourceIp || null,
        userAgent: input.userAgent || null,
      })
      .returning();

    const createdRegistration = insertedRegs[0];

    // If invite entry was matched, update it to CLAIMED
    if (matchedInviteEntryId) {
      await tx
        .update(schema.inviteListEntries)
        .set({
          status: "CLAIMED",
          registrationId: createdRegistration.id,
        })
        .where(eq(schema.inviteListEntries.id, matchedInviteEntryId));
    }

    // 10. Record Consents into `registration_consents` (§25.9, §25.11)
    const rawConsentConfig = (event.consentConfig as any) || {};
    const textVersion = rawConsentConfig.textVersion || "v1.0";
    const consentChoices = input.consents || [];

    const purposesToRecord: Array<"EVENT_PROCESSING" | "LCD_DISPLAY" | "MARKETING"> = [
      "EVENT_PROCESSING",
      "LCD_DISPLAY",
      "MARKETING",
    ];

    await tx.insert(schema.registrationConsents).values(
      purposesToRecord.map((purpose) => {
        const match = consentChoices.find((c) => c.purposeKey === purpose);
        const isGranted = Boolean(match?.granted);
        const purposeText = `${purpose} consent text ${textVersion}`;
        return {
          tenantId: event.tenantId,
          registrationId: createdRegistration.id,
          purposeKey: purpose,
          granted: isGranted,
          textVersion,
          textHash: hashConsentText(purposeText),
          source: (options?.isWalkIn ? "WALK_IN" : "PUBLIC") as "WALK_IN" | "PUBLIC",
          ip: input.sourceIp || null,
          userAgent: input.userAgent || null,
        };
      })
    );

    // 11. Enqueue Background Jobs for REGISTERED attendees (§8.4, §19.1, §25.8)
    if (registrationStatus === "REGISTERED" && ticketCode) {
      // 11a. Create QUEUED email_logs entry (§8.4)
      const [queuedEmailLog] = await tx
        .insert(schema.emailLogs)
        .values({
          tenantId: event.tenantId,
          registrationId: createdRegistration.id,
          eventId: event.id,
          type: "INVITATION",
          toEmail: createdRegistration.email,
          subject: `Thiệp mời: ${event.name} — Mã vé ${ticketCode}`,
          status: "QUEUED",
          sentBy: "SYSTEM",
        })
        .returning({ id: schema.emailLogs.id });

      // 11b. Batch enqueue RENDER_INVITATION, SEND_EMAIL, PUSH_REGISTRATION
      await tx
        .insert(schema.jobs)
        .values([
          {
            tenantId: event.tenantId,
            type: "RENDER_INVITATION",
            payload: {
              registrationId: createdRegistration.id,
              eventId: event.id,
              tenantId: event.tenantId,
            },
            dedupeKey: `render:${createdRegistration.id}`,
            status: "QUEUED",
            attempts: 0,
          },
          {
            tenantId: event.tenantId,
            type: "SEND_EMAIL",
            payload: {
              registrationId: createdRegistration.id,
              type: "INVITATION",
              sentBy: "SYSTEM",
              emailLogId: queuedEmailLog.id,
            },
            dedupeKey: `email_invitation:${createdRegistration.id}`,
            status: "QUEUED",
            attempts: 0,
          },
          {
            tenantId: event.tenantId,
            type: "PUSH_REGISTRATION",
            payload: {
              eventId: event.id,
              tenantId: event.tenantId,
              registrationId: createdRegistration.id,
              eventKind: "REGISTRATION_CREATED",
              dedupeKey: `push:created:${createdRegistration.id}`,
            },
            dedupeKey: `push:created:${createdRegistration.id}`,
            status: "QUEUED",
            attempts: 0,
          },
        ])
        .onConflictDoNothing();

      return {
        success: true,
        statusCode: 201,
        registrationId: createdRegistration.id,
        status: "REGISTERED",
        ticketCode,
        ticketUrl: `/t/${ticketCode}`,
        invitationImageUrl: invitationImageUrl || `/api/public/tickets/${ticketCode}/image`,
      };
    } else {
      return {
        success: true,
        statusCode: 202,
        registrationId: createdRegistration.id,
        status: "PENDING_APPROVAL",
      };
    }
  });
}
