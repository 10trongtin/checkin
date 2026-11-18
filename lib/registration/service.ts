import { eq, and, ne, notInArray, sql, inArray, desc } from "drizzle-orm";
import { db, withTenantContext } from "@/lib/db";
import * as schema from "@/db/schema";
import { generateTicketCode } from "@/lib/ticket/code";
import { signTicket } from "@/lib/ticket/crypto";
import { resolveEventTemplateKey } from "@/lib/ticket/render-service";
import {
  computeEffectiveEventCapacity,
  getEffectiveEventCapacity,
} from "@/lib/saas/limits";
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
  validateAndSanitizeCustomFields,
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
    .where(and(eq(schema.events.slug, cleanSlug), ne(schema.events.status, "DELETED")))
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

  // Calculate overall capacity left by headcount = SUM(1 + plannedGuestCount) (§6.6, §25.5)
  let capacityLeft: number | null = null;
  const effectiveCapacity = await getEffectiveEventCapacity(
    event.tenantId,
    event.capacity
  );
  if (effectiveCapacity !== null && effectiveCapacity !== undefined && Number.isFinite(effectiveCapacity)) {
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
    capacityLeft = Math.max(0, effectiveCapacity - booked);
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
  const textVersion = rawConsentConfig.textVersion || "DRAFT-0.0";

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
      status: event.status as "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED",
      registrationDeadline: event.registrationDeadline,
    },
    formConfig: (event.formConfig as Record<string, any>) || {},
    agencies: agencyList,
    attendeeTypes: attendeeTypeList,
    timeSlots,
    registrationMode: event.registrationMode,
    companionsEnabled: event.companionsEnabled,
    slotsEnabled: event.slotsEnabled,
    allowDuplicatePhone: Boolean(event.allowDuplicatePhone),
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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EventRegistrationContext {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  status: string;
  capacity: number | null;
  registrationDeadline: string;
  ticketPrefix: string;
  registrationMode: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  slotsEnabled: boolean;
  companionsEnabled: boolean;
  allowDuplicatePhone: boolean;
  formConfig?: Record<string, any> | null;
  consentConfig: unknown;
  tenantStatus: "ACTIVE" | "SUSPENDED";
  tenantPlan: string;
  tenantPlanLimits: Record<string, unknown> | null;
}

/**
 * Fast single-query lookup used by POST /register to avoid loading full UI landing/slot lists.
 */
export async function getEventRegistrationContextBySlug(
  slug: string
): Promise<EventRegistrationContext | null> {
  const cleanSlug = slug.trim().toLowerCase();
  const rows = await db
    .select({
      id: schema.events.id,
      tenantId: schema.events.tenantId,
      slug: schema.events.slug,
      name: schema.events.name,
      status: schema.events.status,
      capacity: schema.events.capacity,
      registrationDeadline: schema.events.registrationDeadline,
      ticketPrefix: schema.events.ticketPrefix,
      registrationMode: schema.events.registrationMode,
      slotsEnabled: schema.events.slotsEnabled,
      companionsEnabled: schema.events.companionsEnabled,
      allowDuplicatePhone: schema.events.allowDuplicatePhone,
      formConfig: schema.events.formConfig,
      consentConfig: schema.events.consentConfig,
      tenantStatus: schema.tenants.status,
      tenantPlan: schema.tenants.plan,
      tenantPlanLimits: schema.tenants.planLimits,
    })
    .from(schema.events)
    .leftJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
    .where(eq(schema.events.slug, cleanSlug))
    .limit(1);

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: r.id,
    tenantId: r.tenantId,
    slug: r.slug,
    name: r.name,
    status: r.status,
    capacity: r.capacity,
    registrationDeadline: r.registrationDeadline,
    ticketPrefix: r.ticketPrefix,
    registrationMode: r.registrationMode,
    slotsEnabled: r.slotsEnabled,
    companionsEnabled: r.companionsEnabled,
    allowDuplicatePhone: Boolean(r.allowDuplicatePhone),
    formConfig: (r.formConfig as Record<string, any> | null) || {},
    consentConfig: r.consentConfig,
    tenantStatus: (r.tenantStatus as "ACTIVE" | "SUSPENDED") || "ACTIVE",
    tenantPlan: r.tenantPlan || "INTERNAL",
    tenantPlanLimits: (r.tenantPlanLimits as Record<string, unknown> | null) || null,
  };
}

export type ValidateOnlyRegistrationResult =
  | {
      valid: true;
      statusCode: 200;
      validateOnly: true;
      duplicatePhone: boolean;
      allowDuplicatePhone: boolean;
      duplicateCount?: number;
      message?: string;
    }
  | {
      valid: false;
      statusCode: 400 | 403 | 404 | 409 | 422 | 429;
      code: string;
      message: string;
      fields?: Record<string, string>;
      existing?: {
        maskedFullName: string;
        status: string;
        ticketCode: null;
        existingTicketUrl: string | null;
      };
    };

/**
 * Real-time validation & duplicate phone check (API #2 `validateOnly: true`, §6.5).
 * Checks only submitted fields + duplicate phone status without creating registrations or logs.
 */
export async function validatePublicRegistrationFields(
  slug: string,
  payload: {
    phone?: string;
    fullName?: string;
    email?: string;
    plannedGuestCount?: number;
  },
  options?: { prefetchedContext?: EventRegistrationContext }
): Promise<ValidateOnlyRegistrationResult> {
  const initialEvent =
    options?.prefetchedContext ?? (await getEventRegistrationContextBySlug(slug));

  if (!initialEvent) {
    return {
      valid: false,
      statusCode: 404,
      code: "EVENT_NOT_FOUND",
      message: "Sự kiện không tồn tại",
    };
  }

  if (initialEvent.tenantStatus === "SUSPENDED") {
    return {
      valid: false,
      statusCode: 403,
      code: "TENANT_SUSPENDED",
      message: "Tạm dừng",
    };
  }

  if (initialEvent.status !== "OPEN") {
    return {
      valid: false,
      statusCode: 400,
      code: "EVENT_NOT_OPEN",
      message: "Sự kiện chưa mở hoặc đã đóng đăng ký",
    };
  }

  if (Date.now() > new Date(initialEvent.registrationDeadline).getTime()) {
    return {
      valid: false,
      statusCode: 400,
      code: "REGISTRATION_CLOSED",
      message: "Đã qua thời hạn đăng ký sự kiện",
    };
  }

  const fieldErrors: Record<string, string> = {};

  if (payload.fullName !== undefined) {
    const cleanName = stripHtml(String(payload.fullName || ""));
    if (!cleanName || cleanName.length < 2 || cleanName.length > 80) {
      fieldErrors.fullName = "Họ và tên phải từ 2 đến 80 ký tự";
    }
  }

  if (payload.email !== undefined) {
    const emailRes = normalizeAndValidateEmail(String(payload.email || ""));
    if (!emailRes.valid) {
      fieldErrors.email = "Email chưa đúng định dạng";
    }
  }

  if (payload.plannedGuestCount !== undefined && initialEvent.companionsEnabled) {
    const parsed = Number(payload.plannedGuestCount);
    if (isNaN(parsed) || parsed < 0 || parsed > 10) {
      fieldErrors.plannedGuestCount = "Số người đi cùng từ 0 đến 10";
    }
  }

  const phoneProvided = payload.phone !== undefined;
  let normalizedPhone = "";
  if (phoneProvided) {
    const phoneRes = normalizePhone(String(payload.phone || ""));
    if (!phoneRes.valid) {
      fieldErrors.phone = "Số điện thoại chưa đúng định dạng";
    } else {
      normalizedPhone = phoneRes.normalized;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      statusCode: 422,
      code: "VALIDATION_ERROR",
      message: "Thông tin đăng ký chưa hợp lệ",
      fields: fieldErrors,
    };
  }

  if (!normalizedPhone) {
    return {
      valid: true,
      statusCode: 200,
      validateOnly: true,
      duplicatePhone: false,
      allowDuplicatePhone: initialEvent.allowDuplicatePhone,
    };
  }

  const activeRows = await withTenantContext(initialEvent.tenantId, async (tx) =>
    tx
      .select({
        id: schema.registrations.id,
        fullName: schema.registrations.fullName,
        status: schema.registrations.status,
        ticketCode: schema.registrations.ticketCode,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.eventId, initialEvent.id),
          eq(schema.registrations.tenantId, initialEvent.tenantId),
          eq(schema.registrations.phone, normalizedPhone),
          notInArray(schema.registrations.status, ["CANCELLED", "REJECTED", "EXPIRED"])
        )
      )
      .orderBy(desc(schema.registrations.createdAt))
  );

  if (activeRows.length > 0) {
    if (!initialEvent.allowDuplicatePhone) {
      const latest = activeRows[0];
      const hasTicket =
        (latest.status === "REGISTERED" || latest.status === "CHECKED_IN") &&
        Boolean(latest.ticketCode);
      return {
        valid: false,
        statusCode: 409,
        code: "DUPLICATE_PHONE",
        message: "Số điện thoại này đã đăng ký cho sự kiện",
        existing: {
          maskedFullName: maskFullName(latest.fullName),
          status: latest.status,
          ticketCode: null,
          existingTicketUrl: hasTicket ? `/t/${latest.ticketCode}` : null,
        },
      };
    }

    if (activeRows.length >= 3) {
      return {
        valid: false,
        statusCode: 429,
        code: "PHONE_REGISTRATION_LIMIT",
        message: "Số điện thoại này đã đạt tối đa 3 lần đăng ký cho sự kiện này.",
      };
    }

    return {
      valid: true,
      statusCode: 200,
      validateOnly: true,
      duplicatePhone: true,
      allowDuplicatePhone: true,
      duplicateCount: activeRows.length,
      message: "SĐT này đã đăng ký trước đó — bạn vẫn có thể đăng ký thêm",
    };
  }

  return {
    valid: true,
    statusCode: 200,
    validateOnly: true,
    duplicatePhone: false,
    allowDuplicatePhone: initialEvent.allowDuplicatePhone,
  };
}

/**
 * Atomic Registration Routine (§6, §25.2-§25.5, §25.9)
 * Executes inside withTenantContext using consolidated lock+stats CTE and write CTE
 * so Wave 1 concurrency (300/min) minimizes DB lock hold time and round-trips.
 */
export async function registerAttendee(
  slug: string,
  input: RegistrationInput,
  options?: {
    isWalkIn?: boolean;
    skipApproval?: boolean;
    isTest?: boolean;
    prefetchedContext?: EventRegistrationContext;
    effectiveCap?: number | null;
  }
): Promise<RegistrationSubmitResult> {
  const initialEvent =
    options?.prefetchedContext ?? (await getEventRegistrationContextBySlug(slug));

  if (!initialEvent) {
    return {
      success: false,
      statusCode: 404,
      code: "EVENT_NOT_FOUND",
      message: "Sự kiện không tồn tại",
    };
  }

  const tenantId = initialEvent.tenantId;
  if (initialEvent.tenantStatus === "SUSPENDED") {
    return {
      success: false,
      statusCode: 403,
      code: "TENANT_SUSPENDED",
      message: "Tạm dừng",
    };
  }

  // 1. Pre-lock status, deadline & anti-spam checks (§6.2, §6.4, §6.6)
  if (!options?.isWalkIn && !options?.isTest) {
    if (initialEvent.status !== "OPEN") {
      return {
        success: false,
        statusCode: 400,
        code: "EVENT_NOT_OPEN",
        message: "Sự kiện chưa mở hoặc đã đóng đăng ký",
      };
    }

    if (Date.now() > new Date(initialEvent.registrationDeadline).getTime()) {
      return {
        success: false,
        statusCode: 400,
        code: "REGISTRATION_CLOSED",
        message: "Đã qua thời hạn đăng ký sự kiện",
      };
    }
  }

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

  // 2. Pre-lock CPU-only field & consent validation (§6.1, §25.6, §25.9)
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

  if (!input.agencyId) {
    fieldErrors.agencyId = "Vui lòng chọn Sàn / Đại lý";
  } else if (!UUID_REGEX.test(input.agencyId)) {
    fieldErrors.agencyId = "Sàn / Đại lý được chọn không hợp lệ";
  }

  if (!input.attendeeTypeId) {
    fieldErrors.attendeeTypeId = "Vui lòng chọn loại người tham dự";
  } else if (!UUID_REGEX.test(input.attendeeTypeId)) {
    fieldErrors.attendeeTypeId = "Loại người tham dự không tồn tại";
  }

  let slotUuid: string | null = null;
  if (initialEvent.slotsEnabled) {
    if (!input.timeSlotId) {
      fieldErrors.timeSlotId = "Vui lòng chọn khung giờ tham dự";
    } else if (!UUID_REGEX.test(input.timeSlotId)) {
      fieldErrors.timeSlotId = "Khung giờ tham dự không tồn tại";
    } else {
      slotUuid = input.timeSlotId;
    }
  }

  let plannedGuestCount = 0;
  if (initialEvent.companionsEnabled) {
    const rawGuest =
      input.plannedGuestCount === undefined || input.plannedGuestCount === null
        ? 0
        : input.plannedGuestCount;
    const parsed = Number(rawGuest);
    if (isNaN(parsed) || parsed < 0 || parsed > 10) {
      fieldErrors.plannedGuestCount = "Số người đi cùng từ 0 đến 10";
    } else {
      plannedGuestCount = Math.floor(parsed);
    }
  }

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

  // Validate and sanitize enabled customFields from formConfig (#18)
  const rawFormConfig = ((initialEvent as any).formConfig || {}) as Record<string, any>;
  if (
    !options?.isWalkIn &&
    rawFormConfig?.avatarEnabled !== false &&
    rawFormConfig?.requireAvatar === true &&
    !input.avatarUrl
  ) {
    return {
      success: false,
      statusCode: 422,
      code: "MISSING_AVATAR",
      message: "Vui lòng tải lên ảnh đại diện của bạn",
      fields: {
        avatar: "Vui lòng tải lên ảnh đại diện của bạn",
      },
    };
  }
  const cfResult = validateAndSanitizeCustomFields(
    rawFormConfig,
    input.customFields,
    !options?.isWalkIn
  );
  if (!cfResult.valid) {
    return {
      success: false,
      statusCode: 422,
      code: cfResult.code,
      message: cfResult.message,
      fields: cfResult.fields,
    };
  }
  const sanitizedCustomFields = cfResult.sanitized;

  const normalizedPhone = phoneValidation.normalized;
  const normalizedEmail = emailValidation.valid ? emailValidation.normalized : (input.email || "");

  // Resolve effective plan capacity synchronously (already fetched via events LEFT JOIN tenants)
  const effectiveCap =
    options?.effectiveCap !== undefined
      ? options.effectiveCap
      : computeEffectiveEventCapacity(
          initialEvent.tenantPlan,
          initialEvent.tenantPlanLimits as any,
          initialEvent.capacity
        );

  // Pre-generate 2 candidate ticket codes before acquiring DB lock
  const prefixSeed = initialEvent.ticketPrefix || "PCT";
  const cand1 = generateTicketCode(prefixSeed);
  let cand2 = generateTicketCode(prefixSeed);
  if (cand2 === cand1) {
    cand2 = generateTicketCode(prefixSeed);
  }

  return await withTenantContext(tenantId, async (tx) => {
    // 3A. Acquire row-level lock on event FIRST in its own statement so the subsequent
    // stats/duplicate CTE receives a fresh READ COMMITTED snapshot AFTER prior writers commit.
    const lockRes = await tx.execute(sql`
      SELECT
        e."id",
        e."tenantId",
        e."name",
        e."status",
        e."capacity",
        e."registrationDeadline",
        e."ticketPrefix",
        e."registrationMode",
        e."slotsEnabled",
        e."companionsEnabled",
        e."allowDuplicatePhone",
        e."consentConfig"
      FROM "events" e
      WHERE e."id" = ${initialEvent.id}::uuid
        AND e."tenantId" = ${tenantId}::uuid
      FOR UPDATE
    `);

    const event =
      (lockRes.rows[0] as
        | {
            id: string;
            tenantId: string;
            name: string;
            status: string;
            capacity: number | null;
            registrationDeadline: string;
            ticketPrefix: string;
            registrationMode: "OPEN" | "APPROVAL" | "INVITE_ONLY";
            slotsEnabled: boolean;
            companionsEnabled: boolean;
            allowDuplicatePhone: boolean;
            consentConfig: unknown;
          }
        | undefined) ?? null;

    if (!event) {
      return {
        success: false,
        statusCode: 404,
        code: "EVENT_NOT_FOUND",
        message: "Sự kiện không tồn tại",
      };
    }

    if (!options?.isWalkIn && !options?.isTest) {
      if (event.status !== "OPEN") {
        return {
          success: false,
          statusCode: 400,
          code: "EVENT_NOT_OPEN",
          message: "Sự kiện chưa mở hoặc đã đóng đăng ký",
        };
      }

      if (Date.now() > new Date(event.registrationDeadline).getTime()) {
        return {
          success: false,
          statusCode: 400,
          code: "REGISTRATION_CLOSED",
          message: "Đã qua thời hạn đăng ký sự kiện",
        };
      }
    }

    // 3B. Post-lock fresh-snapshot Validation + 4-Tier Capacity Scan + Candidate Code Check CTE
    const readRes = await tx.execute(sql`
      WITH agency_row AS (
        SELECT a."id", a."quota"
        FROM "agencies" a
        WHERE a."id" = ${input.agencyId}::uuid
          AND a."eventId" = ${initialEvent.id}::uuid
          AND a."tenantId" = ${tenantId}::uuid
          AND a."isActive" = true
        LIMIT 1
      ),
      type_row AS (
        SELECT t."id", t."quota", t."publicSelectable"
        FROM "attendee_types" t
        WHERE t."id" = ${input.attendeeTypeId}::uuid
          AND t."eventId" = ${initialEvent.id}::uuid
          AND t."tenantId" = ${tenantId}::uuid
          AND t."isActive" = true
        LIMIT 1
      ),
      slot_row AS (
        SELECT s."id", s."capacity"
        FROM "event_time_slots" s
        WHERE s."id" = ${slotUuid}::uuid
          AND s."eventId" = ${initialEvent.id}::uuid
          AND s."tenantId" = ${tenantId}::uuid
          AND s."isActive" = true
        LIMIT 1
      ),
      dup_reg AS (
        SELECT
          r."id",
          r."fullName",
          r."status",
          r."ticketCode",
          COUNT(*) OVER ()::int AS dup_count
        FROM "registrations" r
        WHERE r."eventId" = ${initialEvent.id}::uuid
          AND r."tenantId" = ${tenantId}::uuid
          AND r."phone" = ${normalizedPhone}::text
          AND r."status" NOT IN ('CANCELLED', 'REJECTED', 'EXPIRED')
        ORDER BY r."createdAt" DESC
        LIMIT 1
      ),
      inv_entry AS (
        SELECT i."id"
        FROM "invite_list_entries" i
        WHERE i."eventId" = ${initialEvent.id}::uuid
          AND i."tenantId" = ${tenantId}::uuid
          AND i."phone" = ${normalizedPhone}::text
          AND i."status" = 'INVITED'
        LIMIT 1
      ),
      cap_stats AS (
        SELECT
          COALESCE(SUM(1 + r."plannedGuestCount"), 0)::int AS event_people,
          COALESCE(SUM(1 + r."plannedGuestCount") FILTER (WHERE r."timeSlotId" = ${slotUuid}::uuid), 0)::int AS slot_people,
          COUNT(*) FILTER (WHERE r."agencyId" = ${input.agencyId}::uuid)::int AS agency_regs,
          COUNT(*) FILTER (WHERE r."attendeeTypeId" = ${input.attendeeTypeId}::uuid)::int AS type_regs
        FROM "registrations" r
        WHERE r."eventId" = ${initialEvent.id}::uuid
          AND r."tenantId" = ${tenantId}::uuid
          AND r."status" IN ('PENDING_APPROVAL', 'REGISTERED', 'CHECKED_IN')
      ),
      code_chk AS (
        SELECT
          NOT EXISTS (SELECT 1 FROM "registrations" r WHERE r."ticketCode" = ${cand1}::text) AS c1_free,
          NOT EXISTS (SELECT 1 FROM "registrations" r WHERE r."ticketCode" = ${cand2}::text) AS c2_free
      )
      SELECT
        (SELECT row_to_json(ar) FROM agency_row ar) AS "agency",
        (SELECT row_to_json(tr) FROM type_row tr) AS "attendeeType",
        (SELECT row_to_json(sr) FROM slot_row sr) AS "timeSlot",
        (SELECT row_to_json(dr) FROM dup_reg dr) AS "dupReg",
        (SELECT i."id"::text FROM inv_entry i) AS "inviteEntryId",
        (SELECT row_to_json(cs) FROM cap_stats cs) AS "stats",
        (SELECT row_to_json(cc) FROM code_chk cc) AS "codeCheck"
    `);

    const row = readRes.rows[0] as
      | {
          agency: { id: string; quota: number | null } | null;
          attendeeType: { id: string; quota: number | null; publicSelectable: boolean } | null;
          timeSlot: { id: string; capacity: number | null } | null;
          dupReg: {
            id: string;
            fullName: string;
            status: string;
            ticketCode: string | null;
            dup_count: number;
          } | null;
          inviteEntryId: string | null;
          stats: {
            event_people: number;
            slot_people: number;
            agency_regs: number;
            type_regs: number;
          } | null;
          codeCheck: { c1_free: boolean; c2_free: boolean } | null;
        }
      | undefined;

    const dbFieldErrors: Record<string, string> = {};
    if (!row?.agency) {
      dbFieldErrors.agencyId = "Sàn / Đại lý được chọn không hợp lệ";
    }
    if (!row?.attendeeType) {
      dbFieldErrors.attendeeTypeId = "Loại người tham dự không tồn tại";
    } else if (!options?.isWalkIn && !row.attendeeType.publicSelectable) {
      dbFieldErrors.attendeeTypeId = "Loại người tham dự này không được phép tự chọn";
    }
    if (event.slotsEnabled) {
      if (!slotUuid) {
        dbFieldErrors.timeSlotId = "Vui lòng chọn khung giờ tham dự";
      } else if (!row?.timeSlot) {
        dbFieldErrors.timeSlotId = "Khung giờ tham dự không tồn tại";
      }
    }

    if (Object.keys(dbFieldErrors).length > 0) {
      return {
        success: false,
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: "Thông tin đăng ký chưa hợp lệ",
        fields: dbFieldErrors,
      };
    }

    // 4. Duplicate Phone Check (§6.4, §6.5)
    if (row?.dupReg) {
      if (!event.allowDuplicatePhone) {
        const existing = row.dupReg;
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

      if (!options?.isWalkIn && (row.dupReg.dup_count ?? 0) >= 3) {
        return {
          success: false,
          statusCode: 429,
          code: "PHONE_REGISTRATION_LIMIT",
          message: "Số điện thoại này đã đạt tối đa 3 lần đăng ký cho sự kiện này.",
        };
      }
    }

    // 5. Invite List check for INVITE_ONLY Mode (§25.4)
    let matchedInviteEntryId: string | null = null;
    if (event.registrationMode === "INVITE_ONLY" && !options?.isWalkIn) {
      if (!row?.inviteEntryId) {
        return {
          success: false,
          statusCode: 422,
          code: "NOT_INVITED",
          message: "Thông tin chưa có trong danh sách khách mời của sự kiện, vui lòng liên hệ BTC",
        };
      }
      matchedInviteEntryId = row.inviteEntryId;
    }

    // 6. 4-Tier Atomic Capacity Check from single scan (§25.5)
    const stats = row?.stats || {
      event_people: 0,
      slot_people: 0,
      agency_regs: 0,
      type_regs: 0,
    };
    const partySize = 1 + plannedGuestCount;

    if (effectiveCap !== null && effectiveCap !== undefined) {
      if (stats.event_people + partySize > effectiveCap) {
        return {
          success: false,
          statusCode: 409,
          code: "EVENT_FULL",
          message: "Đã đủ số lượng đăng ký cho sự kiện",
        };
      }
    }

    if (event.slotsEnabled && row?.timeSlot && row.timeSlot.capacity !== null) {
      if (stats.slot_people + partySize > row.timeSlot.capacity) {
        return {
          success: false,
          statusCode: 409,
          code: "SLOT_FULL",
          message: "Khung giờ đã chọn đã đủ chỗ",
        };
      }
    }

    if (row?.agency && row.agency.quota !== null) {
      if (stats.agency_regs + 1 > row.agency.quota) {
        return {
          success: false,
          statusCode: 409,
          code: "AGENCY_QUOTA_FULL",
          message: "Sàn / Đại lý đã đủ hạn mức đăng ký",
        };
      }
    }

    if (row?.attendeeType && row.attendeeType.quota !== null) {
      if (stats.type_regs + 1 > row.attendeeType.quota) {
        return {
          success: false,
          statusCode: 409,
          code: "TYPE_QUOTA_FULL",
          message: "Loại người tham dự đã đủ hạn mức",
        };
      }
    }

    // 7. Determine Registration Status & Ticket Code (§25.4)
    let registrationStatus: "REGISTERED" | "PENDING_APPROVAL" = "REGISTERED";
    if (options?.isWalkIn || options?.skipApproval) {
      registrationStatus = "REGISTERED";
    } else if (event.registrationMode === "OPEN") {
      registrationStatus = "REGISTERED";
    } else {
      registrationStatus = "PENDING_APPROVAL";
    }

    let ticketCode: string | null = null;
    let ticketSignature: string | null = null;
    let invitationImageUrl: string | null = null;

    if (registrationStatus === "REGISTERED") {
      const eventPrefix = event.ticketPrefix || "PCT";
      if (eventPrefix === prefixSeed && row?.codeCheck?.c1_free) {
        ticketCode = cand1;
      } else if (eventPrefix === prefixSeed && row?.codeCheck?.c2_free) {
        ticketCode = cand2;
      } else {
        for (let attempt = 0; attempt < 5; attempt++) {
          const candidate = generateTicketCode(eventPrefix);
          const existingCode = await tx
            .select({ id: schema.registrations.id })
            .from(schema.registrations)
            .where(eq(schema.registrations.ticketCode, candidate))
            .limit(1);

          if (existingCode.length === 0) {
            ticketCode = candidate;
            break;
          }
        }
      }

      if (!ticketCode) {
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

    // 8. Single Write CTE: registration + invite claim + 3 consents + email_log + 3 jobs
    const rawConsentConfig = (event.consentConfig as any) || {};
    const textVersion = rawConsentConfig.textVersion || "DRAFT-0.0";
    const consentChoices = input.consents || [];

    const epChoice = consentChoices.find((c) => c.purposeKey === "EVENT_PROCESSING");
    const lcdChoice = consentChoices.find((c) => c.purposeKey === "LCD_DISPLAY");
    const mktChoice = consentChoices.find((c) => c.purposeKey === "MARKETING");

    const epGranted = Boolean(epChoice?.granted);
    const lcdGranted = Boolean(lcdChoice?.granted);
    const mktGranted = Boolean(mktChoice?.granted);

    const epIncluded = epChoice !== undefined;
    const lcdIncluded = lcdChoice !== undefined;
    const mktIncluded = mktChoice !== undefined;

    const epHash = hashConsentText(`EVENT_PROCESSING consent text ${textVersion}`);
    const lcdHash = hashConsentText(`LCD_DISPLAY consent text ${textVersion}`);
    const mktHash = hashConsentText(`MARKETING consent text ${textVersion}`);

    const registrationSource = options?.isWalkIn ? "WALK_IN" : "PUBLIC";
    const consentSource = options?.isWalkIn ? "WALK_IN" : "PUBLIC";
    const slotIdToSave = event.slotsEnabled ? slotUuid : null;
    const avatarUrlVal = input.avatarUrl || null;
    const customFieldsJson = JSON.stringify(sanitizedCustomFields);
    const sourceIpVal = input.sourceIp || null;
    const userAgentVal = input.userAgent || null;
    const shouldEnqueueEmailAndJobs = registrationStatus === "REGISTERED" && Boolean(ticketCode);
    const emailSubject = `Thiệp mời: ${event.name} — Mã vé ${ticketCode || ""}`;

    const writeRes = await tx.execute(sql`
      WITH ins_reg AS (
        INSERT INTO "registrations" (
          "tenantId", "eventId", "agencyId", "attendeeTypeId", "timeSlotId",
          "fullName", "phone", "email", "avatarUrl", "customFields",
          "status", "plannedGuestCount", "registrationSource", "inviteEntryId",
          "ticketCode", "ticketSignature", "ticketVersion", "invitationImageUrl",
          "sourceIp", "userAgent"
        )
        VALUES (
          ${tenantId}::uuid,
          ${event.id}::uuid,
          ${input.agencyId}::uuid,
          ${input.attendeeTypeId}::uuid,
          ${slotIdToSave}::uuid,
          ${cleanFullName}::text,
          ${normalizedPhone}::text,
          ${normalizedEmail}::text,
          ${avatarUrlVal}::text,
          ${customFieldsJson}::jsonb,
          ${registrationStatus}::registration_status,
          ${plannedGuestCount}::int,
          ${registrationSource}::registration_source,
          ${matchedInviteEntryId}::uuid,
          ${ticketCode}::text,
          ${ticketSignature}::text,
          1,
          ${invitationImageUrl}::text,
          ${sourceIpVal}::text,
          ${userAgentVal}::text
        )
        RETURNING "id"
      ),
      upd_invite AS (
        UPDATE "invite_list_entries" i
        SET "status" = 'CLAIMED'::invite_entry_status,
            "registrationId" = (SELECT "id" FROM ins_reg)
        WHERE ${matchedInviteEntryId}::uuid IS NOT NULL
          AND i."id" = ${matchedInviteEntryId}::uuid
          AND i."tenantId" = ${tenantId}::uuid
      ),
      ins_consents AS (
        INSERT INTO "registration_consents" (
          "tenantId", "registrationId", "purposeKey", "granted",
          "textVersion", "textHash", "source", "ip", "userAgent"
        )
        SELECT
          ${tenantId}::uuid,
          ins_reg."id",
          v.purpose::consent_purpose_key,
          v.granted,
          ${textVersion}::text,
          v.text_hash,
          ${consentSource}::consent_source,
          ${sourceIpVal}::text,
          ${userAgentVal}::text
        FROM ins_reg
        CROSS JOIN (
          VALUES
            ('EVENT_PROCESSING', ${epGranted}::boolean, ${epHash}::text, ${epIncluded}::boolean),
            ('LCD_DISPLAY', ${lcdGranted}::boolean, ${lcdHash}::text, ${lcdIncluded}::boolean),
            ('MARKETING', ${mktGranted}::boolean, ${mktHash}::text, ${mktIncluded}::boolean)
        ) AS v(purpose, granted, text_hash, included)
        WHERE v.included = true
      ),
      ins_email AS (
        INSERT INTO "email_logs" (
          "tenantId", "registrationId", "eventId", "type",
          "toEmail", "subject", "status", "sentBy"
        )
        SELECT
          ${tenantId}::uuid,
          ins_reg."id",
          ${event.id}::uuid,
          'INVITATION'::email_type,
          ${normalizedEmail}::text,
          ${emailSubject}::text,
          'QUEUED'::email_status,
          'SYSTEM'::email_sent_by
        FROM ins_reg
        WHERE ${shouldEnqueueEmailAndJobs}::boolean = true
        RETURNING "id"
      ),
      ins_jobs AS (
        INSERT INTO "jobs" (
          "tenantId", "type", "payload", "dedupeKey", "status", "attempts"
        )
        SELECT
          ${tenantId}::uuid,
          j.job_type::job_type,
          j.payload,
          j.dedupe_key,
          'QUEUED'::job_status,
          0
        FROM ins_reg
        JOIN ins_email ON true
        CROSS JOIN LATERAL (
          VALUES
            (
              'RENDER_INVITATION',
              jsonb_build_object(
                'registrationId', ins_reg."id"::text,
                'eventId', ${event.id}::text,
                'tenantId', ${tenantId}::text
              ),
              'render:' || ins_reg."id"::text
            ),
            (
              'SEND_EMAIL',
              jsonb_build_object(
                'registrationId', ins_reg."id"::text,
                'type', 'INVITATION',
                'sentBy', 'SYSTEM',
                'emailLogId', ins_email."id"::text
              ),
              'email_invitation:' || ins_reg."id"::text
            ),
            (
              'PUSH_REGISTRATION',
              jsonb_build_object(
                'eventId', ${event.id}::text,
                'tenantId', ${tenantId}::text,
                'registrationId', ins_reg."id"::text,
                'eventKind', 'REGISTRATION_CREATED',
                'dedupeKey', 'push:created:' || ins_reg."id"::text
              ),
              'push:created:' || ins_reg."id"::text
            )
        ) AS j(job_type, payload, dedupe_key)
        ON CONFLICT ("dedupeKey") DO NOTHING
      )
      SELECT "id"::text AS "registrationId" FROM ins_reg
    `);

    const createdId = (writeRes.rows[0] as { registrationId: string } | undefined)?.registrationId;
    if (!createdId) {
      throw new Error("REGISTRATION_INSERT_EMPTY");
    }

    if (shouldEnqueueEmailAndJobs && ticketCode) {
      return {
        success: true,
        statusCode: 201,
        registrationId: createdId,
        status: "REGISTERED",
        ticketCode,
        ticketUrl: `/t/${ticketCode}`,
        invitationImageUrl: invitationImageUrl || `/api/public/tickets/${ticketCode}/image`,
      };
    }

    return {
      success: true,
      statusCode: 202,
      registrationId: createdId,
      status: "PENDING_APPROVAL",
    };
  });
}
