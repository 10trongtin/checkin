import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, ne, sql, desc, asc, or, ilike, inArray } from "drizzle-orm";
import {
  EVENT_PRESETS,
  DEFAULT_ATTENDEE_TYPES,
  DEFAULT_CONSENT_CHECKBOX_LABEL,
  DEFAULT_CONSENT_TEXT_VERSION,
} from "@/lib/presets";
import { resolveBranding } from "@/lib/registration/service";
import { validateAndNormalizeBrandConfig } from "@/lib/admin/brand-settings";
import { checkOpenEventsLimit, getEffectiveEventCapacity, getTenantPlanLimits, resolveFeatureFlags } from "@/lib/saas/limits";
import { invalidateHostCache } from "@/lib/saas/host";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { logAudit } from "@/lib/audit/log";
import { generateAndHashLcdToken } from "@/lib/lcd/service";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import { enqueueJob } from "@/lib/jobs/queue";
import {
  EventInvitationConfig,
  normalizeCustomInvitationLayout,
} from "@/lib/templates";
import * as XLSX from "xlsx";
import { randomBytes, randomUUID } from "crypto";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { maskPhone } from "@/lib/checkin/service";
import {
  isReservedEventSlug,
  suggestNonReservedSlug,
} from "@/lib/saas/config";
import { isSystemDataPushEnabled } from "@/lib/super/system-settings";
import { resolvePoweredByBranding } from "@/lib/billing/branding";
import { getEventRejectionCount } from "@/lib/billing/rejection-counts";
import { isSelfServeTenant } from "@/lib/billing/plan-catalog";
import { trackServerEvent } from "@/lib/billing/tracking";

export interface CreateEventInput {
  name: string;
  slug?: string;
  description?: string;
  presetKey?: "LE_MO_BAN" | "THAM_QUAN_NHA_MAU" | "SU_KIEN_MO";
  status?: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
  startsAt: string;
  endsAt: string;
  registrationDeadline?: string;
  location: string;
  capacity?: number | null;
  ticketPrefix?: string;
  coverImageUrl?: string | null;
  brandOverride?: any;
  landingConfig?: any;
  registrationMode?: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  slotsEnabled?: boolean;
  companionsEnabled?: boolean;
  allowDuplicatePhone?: boolean;
  reminderConfig?: any;
  embedConfig?: any;
  consentConfig?: any;
  formConfig?: any;
  invitationConfig?: any;
  agencies?: string[];
}

export interface CloneEventInput {
  name: string;
  startsAt: string;
  endsAt: string;
  registrationDeadline: string;
  slug?: string;
  ticketPrefix?: string;
}

export interface UpdateEventInput {
  name?: string;
  slug?: string;
  description?: string;
  startsAt?: string;
  endsAt?: string;
  registrationDeadline?: string;
  location?: string;
  capacity?: number | null;
  ticketPrefix?: string;
  coverImageUrl?: string | null;
  brandOverride?: any;
  landingConfig?: any;
  formConfig?: any;
  invitationConfig?: any;
  lcdConfig?: any;
  status?: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
  registrationMode?: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  slotsEnabled?: boolean;
  companionsEnabled?: boolean;
  allowDuplicatePhone?: boolean;
  reminderConfig?: any;
  embedConfig?: any;
  consentConfig?: any;
  notifyOnRejection?: boolean;
  confirmImportLater?: boolean;
}

/** Strips sensitive LCD token fields before returning event objects to client UI (§10.2, API #38). */
function sanitizeLcdConfigForResponse(rawLcd: any) {
  const lcd = rawLcd && typeof rawLcd === "object" ? { ...rawLcd } : {};
  const hasToken = Boolean(lcd.tokenHash || lcd.token);
  delete lcd.token;
  delete lcd.tokenHash;
  return {
    ...lcd,
    hasToken,
  };
}

/** Generates a random secret token + SHA-256 hash pair for LCD display (§10.2, API #38). */
function createInitialLcdConfig(welcomeDurationSeconds: number, standbyMessage: string) {
  const { tokenHash } = generateAndHashLcdToken();
  return {
    tokenHash,
    tokenRotatedAt: new Date().toISOString(),
    welcomeDurationSeconds,
    standbyMessage,
  };
}

/**
 * Generates a clean URL slug from Vietnamese string.
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Resolves and validates an event slug against the single reserved-slug constant (§5.1).
 * Throws 422 SLUG_RESERVED when caller explicitly enters a reserved slug; suffixes auto-generated slugs.
 */
function resolveEventSlugOrThrow(
  explicitSlug: string | undefined,
  fallbackText: string
): string {
  const rawExplicit = explicitSlug ? explicitSlug.trim().toLowerCase() : "";
  const candidate = rawExplicit ? slugify(rawExplicit) : slugify(fallbackText);

  if (rawExplicit && (isReservedEventSlug(rawExplicit) || isReservedEventSlug(candidate))) {
    const base = isReservedEventSlug(rawExplicit) ? rawExplicit : candidate;
    const suggested = suggestNonReservedSlug(base);
    const error: any = new Error(
      `Đường dẫn "${base}" thuộc từ khoá dành riêng của hệ thống. Gợi ý: "${suggested}".`
    );
    error.statusCode = 422;
    error.code = "SLUG_RESERVED";
    error.suggestion = suggested;
    throw error;
  }

  if (isReservedEventSlug(candidate)) {
    return suggestNonReservedSlug(candidate);
  }

  return candidate;
}

/**
 * List events for the specified tenant with attendee counts (§10.4).
 */
export async function listAdminEvents(
  tenantId: string,
  options?: { search?: string; status?: string }
) {
  let conditions: any[] = [
    eq(schema.events.tenantId, tenantId),
    ne(schema.events.status, "DELETED"),
  ];

  if (options?.status) {
    conditions.push(eq(schema.events.status, options.status as any));
  }

  if (options?.search) {
    const term = `%${options.search.trim()}%`;
    conditions.push(
      or(ilike(schema.events.name, term), ilike(schema.events.location, term))
    );
  }

  const [eventList, domainCountRows] = await Promise.all([
    db
      .select()
      .from(schema.events)
      .where(and(...conditions))
      .orderBy(desc(schema.events.createdAt)),
    db
      .select({
        eventId: schema.eventDomains.eventId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.tenantId, tenantId),
          ne(schema.eventDomains.status, "DISABLED")
        )
      )
      .groupBy(schema.eventDomains.eventId),
  ]);

  const domainCountByEvent = new Map<string, number>();
  for (const row of domainCountRows) {
    domainCountByEvent.set(row.eventId, Number(row.count) || 0);
  }

  // Augment each event with registration counts
  const results = [];
  for (const ev of eventList) {
    const regStats = await db
      .select({
        total: sql<number>`count(*)`,
        registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))`,
        checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')`,
        pendingApproval: sql<number>`count(*) filter (where ${schema.registrations.status} = 'PENDING_APPROVAL')`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          eq(schema.registrations.eventId, ev.id)
        )
      );

    const stats = regStats[0] || { total: 0, registered: 0, checkedIn: 0, pendingApproval: 0 };

    results.push({
      ...ev,
      customDomainCount: domainCountByEvent.get(ev.id) ?? 0,
      effectiveUrls: await getEffectiveEventDomainInfo(ev.id, ev.slug),
      stats: {
        total: Number(stats.total) || 0,
        registered: Number(stats.registered) || 0,
        checkedIn: Number(stats.checkedIn) || 0,
        pendingApproval: Number(stats.pendingApproval) || 0,
      },
    });
  }

  return results;
}

/**
 * Get detailed event configuration including branding, attendee types, time slots, and agencies.
 */
export async function getAdminEvent(tenantId: string, eventId: string) {
  const eventList = await db
    .select()
    .from(schema.events)
    .where(
      and(
        eq(schema.events.id, eventId),
        eq(schema.events.tenantId, tenantId),
        ne(schema.events.status, "DELETED")
      )
    )
    .limit(1);

  if (eventList.length === 0) {
    return null;
  }

  const event = eventList[0];

  // Tenant branding
  const tenantList = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  const tenant = tenantList[0];
  const branding = resolveBranding(event.brandOverride, tenant?.brandConfig);

  // Template key
  let invitationTemplateKey = "navy-sang-trong";
  const invConfig = (event.invitationConfig as any) || {};
  if (invConfig.templateId) {
    const tmpl = await db
      .select({ key: schema.invitationTemplates.key })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.id, invConfig.templateId))
      .limit(1);
    if (tmpl.length > 0) {
      invitationTemplateKey = tmpl[0].key;
    }
  }

  // Agencies (lấy toàn bộ cả ẩn và hiện để sửa trong Wizard không mất Sàn tạm ẩn)
  const agencyList = await db
    .select()
    .from(schema.agencies)
    .where(
      and(
        eq(schema.agencies.tenantId, tenantId),
        eq(schema.agencies.eventId, eventId)
      )
    )
    .orderBy(asc(schema.agencies.sortOrder), asc(schema.agencies.createdAt));

  // Attendee Types
  const attendeeTypeList = await db
    .select()
    .from(schema.attendeeTypes)
    .where(
      and(
        eq(schema.attendeeTypes.tenantId, tenantId),
        eq(schema.attendeeTypes.eventId, eventId)
      )
    )
    .orderBy(schema.attendeeTypes.sortOrder);

  // Time Slots
  const slotList = await db
    .select()
    .from(schema.eventTimeSlots)
    .where(
      and(
        eq(schema.eventTimeSlots.tenantId, tenantId),
        eq(schema.eventTimeSlots.eventId, eventId)
      )
    )
    .orderBy(schema.eventTimeSlots.sortOrder);

  // Registration counts & template lock indicator (§19.2)
  const [regCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${schema.registrations.status} not in ('CANCELLED', 'REJECTED'))::int`,
    })
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.tenantId, tenantId),
        eq(schema.registrations.eventId, eventId)
      )
    );
  const totalRegistrationCount = Number(regCounts?.total || 0);
  const activeRegistrationCount = Number(regCounts?.active || 0);
  const isTemplateLocked =
    (event.status === "OPEN" || event.status === "CLOSED") && totalRegistrationCount > 0;

  // Invite list stats
  const [inviteStatsRow] = await db
    .select({
      totalInvited: sql<number>`count(*)::int`,
      totalClaimed: sql<number>`count(*) filter (where ${schema.inviteListEntries.status} = 'CLAIMED')::int`,
    })
    .from(schema.inviteListEntries)
    .where(
      and(
        eq(schema.inviteListEntries.tenantId, tenantId),
        eq(schema.inviteListEntries.eventId, eventId)
      )
    );

  // Integration summary (never exposes signing secret)
  const [integrationRow] = await db
    .select({
      enabled: schema.eventIntegrations.enabled,
      destinationUrl: schema.eventIntegrations.destinationUrl,
      events: schema.eventIntegrations.events,
      signingSecretEncrypted: schema.eventIntegrations.signingSecretEncrypted,
    })
    .from(schema.eventIntegrations)
    .where(
      and(
        eq(schema.eventIntegrations.tenantId, tenantId),
        eq(schema.eventIntegrations.eventId, eventId)
      )
    )
    .limit(1);

  const [effectiveUrls, poweredBy] = await Promise.all([
    getEffectiveEventDomainInfo(event.id, event.slug),
    resolvePoweredByBranding(tenantId, event.id),
  ]);
  const featureFlags = resolveFeatureFlags(tenant?.featureFlags);
  const dataPushEnabled = (await isSystemDataPushEnabled()) && featureFlags.integrationsEnabled;

  // Assigned staff / receptionists for Step 4 & Step 5 readiness check (§10.3, §18.15)
  const assignedStaffRows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      role: schema.users.role,
      assignmentRole: schema.eventAssignments.assignmentRole,
    })
    .from(schema.eventAssignments)
    .innerJoin(schema.users, eq(schema.eventAssignments.userId, schema.users.id))
    .where(
      and(
        eq(schema.eventAssignments.tenantId, tenantId),
        eq(schema.eventAssignments.eventId, eventId),
        eq(schema.users.isActive, true)
      )
    );

  const assignedReceptionistsCount = assignedStaffRows.filter(
    (s) => s.assignmentRole === "RECEPTIONIST" || s.role === "RECEPTIONIST"
  ).length;

  return {
    event: {
      ...event,
      lcdConfig: sanitizeLcdConfigForResponse(event.lcdConfig),
    },
    branding,
    invitationTemplateKey,
    agencies: agencyList,
    attendeeTypes: attendeeTypeList,
    timeSlots: slotList,
    effectiveUrls,
    poweredBy: {
      visible: poweredBy.visible,
      text: poweredBy.text,
    },
    assignedStaff: assignedStaffRows,
    assignedReceptionistsCount,
    registrationCounts: {
      total: totalRegistrationCount,
      active: activeRegistrationCount,
    },
    isTemplateLocked,
    inviteStats: {
      totalInvited: Number(inviteStatsRow?.totalInvited || 0),
      totalClaimed: Number(inviteStatsRow?.totalClaimed || 0),
    },
    featureFlags,
    integration: integrationRow
      ? {
          enabled: integrationRow.enabled,
          dataPushEnabled,
          destinationUrl: integrationRow.destinationUrl,
          events: (integrationRow.events as string[]) || [],
          hasSigningSecret: Boolean(integrationRow.signingSecretEncrypted),
        }
      : {
          enabled: false,
          dataPushEnabled,
          destinationUrl: "",
          events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN"],
          hasSigningSecret: false,
        },
  };
}

/**
 * Creates a new event with preset application (§10.3, §25.1, §25.2).
 */
export async function createAdminEvent(
  tenantId: string,
  userId: string,
  input: CreateEventInput
) {
  // Validate dates
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) {
    const error: any = new Error("Thời gian bắt đầu hoặc kết thúc không hợp lệ");
    error.statusCode = 422;
    error.code = "INVALID_DATE";
    throw error;
  }

  if (endsAt.getTime() <= startsAt.getTime()) {
    const error: any = new Error("Thời gian kết thúc phải diễn ra sau thời gian bắt đầu");
    error.statusCode = 422;
    error.code = "INVALID_DATE_RANGE";
    throw error;
  }

  const deadline = input.registrationDeadline
    ? new Date(input.registrationDeadline)
    : startsAt;

  // Preset configuration resolution (§25.1)
  const presetKey = input.presetKey || "SU_KIEN_MO";
  const preset = EVENT_PRESETS[presetKey] || EVENT_PRESETS.SU_KIEN_MO;

  // Slug generation with reserved slug check (§5.1) + collision avoidance
  let slug = resolveEventSlugOrThrow(input.slug, input.name);
  if (!slug) slug = `su-kien-${Date.now()}`;

  const existingSlug = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(eq(schema.events.slug, slug))
    .limit(1);

  if (existingSlug.length > 0) {
    slug = `${slug}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  // Default ticket prefix
  const ticketPrefix = (
    input.ticketPrefix ||
    input.name.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, "") ||
    "PCT"
  ).slice(0, 5);

  // Default invitation template
  const defaultTemplate = await db
    .select({ id: schema.invitationTemplates.id })
    .from(schema.invitationTemplates)
    .where(eq(schema.invitationTemplates.key, "navy-sang-trong"))
    .limit(1);

  const invitationConfig = input.invitationConfig || {
    templateId: defaultTemplate[0]?.id || null,
    textColor: "#0A2969",
    qrPosition: "bottom-center",
  };

  const initialStatus = input.status || "DRAFT";

  // Check open events limit if status is OPEN (§17.9)
  if (initialStatus === "OPEN") {
    const limitCheck = await checkOpenEventsLimit(tenantId);
    if (!limitCheck.allowed) {
      const error: any = new Error(
        `Đã đạt hạn mức tối đa (${limitCheck.max} sự kiện đang mở) của gói dịch vụ.`
      );
      error.statusCode = 422;
      error.code = "PLAN_EVENT_LIMIT";
      throw error;
    }
  }

  const normalizedBrandOverride =
    input.brandOverride && typeof input.brandOverride === "object"
      ? validateAndNormalizeBrandConfig(input.brandOverride)
      : null;

  // Transaction to create event + default attendee types + agencies
  const createdEvent = await db.transaction(async (tx) => {
    const [eventRow] = await tx
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: userId,
        name: input.name,
        slug,
        description: input.description || null,
        presetKey: preset.presetKey,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        registrationDeadline: deadline.toISOString(),
        location: input.location,
        capacity: input.capacity ?? null,
        ticketPrefix,
        coverImageUrl: input.coverImageUrl ?? null,
        status: initialStatus,
        registrationMode: input.registrationMode ?? preset.registrationMode,
        slotsEnabled: input.slotsEnabled ?? preset.slotsEnabled,
        companionsEnabled: input.companionsEnabled ?? preset.companionsEnabled,
        allowDuplicatePhone: Boolean(input.allowDuplicatePhone ?? false),
        reminderConfig: input.reminderConfig ?? preset.reminderConfig,
        formConfig: input.formConfig ?? preset.formConfig,
        embedConfig: input.embedConfig ?? preset.embedConfig,
        consentConfig:
          input.consentConfig && typeof input.consentConfig === "object"
            ? {
                textVersion:
                  typeof input.consentConfig.textVersion === "string" &&
                  input.consentConfig.textVersion.trim()
                    ? input.consentConfig.textVersion.trim()
                    : preset.consentConfig.textVersion,
                checkboxLabel:
                  typeof input.consentConfig.checkboxLabel === "string" &&
                  input.consentConfig.checkboxLabel.trim()
                    ? input.consentConfig.checkboxLabel.trim()
                    : preset.consentConfig.checkboxLabel,
              }
            : preset.consentConfig,
        invitationConfig,
        landingConfig: input.landingConfig ?? {
          heroTitle: input.name,
          heroSubtitle: `Diễn ra tại ${input.location}`,
          enableCountdown: true,
          aboutHtml: input.description || `Chào mừng Quý khách tham dự ${input.name}`,
          mapEmbedUrl: "",
        },
        brandOverride: normalizedBrandOverride,
        lcdConfig: createInitialLcdConfig(
          10,
          `Chào mừng Quý khách đến với ${input.name}`
        ),
      })
      .returning();

    // 1. Seed 5 default attendee types (§25.2)
    for (const at of DEFAULT_ATTENDEE_TYPES) {
      await tx.insert(schema.attendeeTypes).values({
        tenantId,
        eventId: eventRow.id,
        code: at.code,
        name: at.name,
        colorHex: at.colorHex,
        quota: at.quota,
        publicSelectable: at.publicSelectable,
        receptionNote: at.receptionNote,
        sortOrder: at.sortOrder,
        isActive: true,
      });
    }

    // 2. Seed default agencies if provided or create basic set
    const agencyNames =
      input.agencies && input.agencies.length > 0
        ? input.agencies
        : ["Sàn Picity Miền Nam", "Sàn Picity Miền Bắc", "Khách hàng Tự do"];

    for (const agName of agencyNames) {
      await tx.insert(schema.agencies).values({
        tenantId,
        eventId: eventRow.id,
        name: agName,
        isActive: true,
      });
    }

    // 2b. Seed default editable time slots when slotsEnabled is true (§25.3, #5)
    if (eventRow.slotsEnabled) {
      const startMs = startsAt.getTime();
      const endMs = endsAt.getTime();
      const durationMs = endMs - startMs;

      if (durationMs >= 2 * 3600 * 1000) {
        const midIso = new Date(startMs + Math.floor(durationMs / 2)).toISOString();
        await tx.insert(schema.eventTimeSlots).values([
          {
            tenantId,
            eventId: eventRow.id,
            label: "Ca 1 (Đầu giờ)",
            startsAt: startsAt.toISOString(),
            endsAt: midIso,
            capacity: null,
            sortOrder: 1,
            isActive: true,
          },
          {
            tenantId,
            eventId: eventRow.id,
            label: "Ca 2 (Cuối giờ)",
            startsAt: midIso,
            endsAt: endsAt.toISOString(),
            capacity: null,
            sortOrder: 2,
            isActive: true,
          },
        ]);
      } else {
        await tx.insert(schema.eventTimeSlots).values({
          tenantId,
          eventId: eventRow.id,
          label: "Ca tham quan chính",
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          capacity: null,
          sortOrder: 1,
          isActive: true,
        });
      }
    }

    // 3. If created by an EVENT_MANAGER, automatically assign them to this event (§11)
    const [creator] = await tx
      .select({ role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (creator && creator.role === "EVENT_MANAGER") {
      await tx.insert(schema.eventAssignments).values({
        tenantId,
        eventId: eventRow.id,
        userId,
        assignmentRole: "EVENT_MANAGER",
      });
    }

    return eventRow;
  });

  // Record audit log (§9.1, §12.4)
  await logAudit({
    tenantId,
    actorUserId: userId,
    action: "event.create",
    entityType: "event",
    entityId: createdEvent.id,
    detail: {
      name: createdEvent.name,
      slug: createdEvent.slug,
      presetKey: createdEvent.presetKey,
      status: createdEvent.status,
    },
  });

  invalidateHostCache(createdEvent.slug);

  // Fire GA4 event_created once for the tenant's very first event (SELF_SERVE only, non-blocking §5.5)
  void (async () => {
    try {
      const [[tenantRow], [evCountRow]] = await Promise.all([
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
          .from(schema.events)
          .where(
            and(
              eq(schema.events.tenantId, tenantId),
              sql`${schema.events.deletedAt} is null`
            )
          ),
      ]);
      if (
        tenantRow &&
        isSelfServeTenant({ ...tenantRow, hasPaidSubscription: false }) &&
        Number(evCountRow?.count ?? 0) === 1
      ) {
        await trackServerEvent({
          name: "event_created",
          clientId: tenantId,
          params: { event_kind: createdEvent.presetKey },
        });
      }
    } catch {
      // Non-fatal analytics hook
    }
  })();

  return createdEvent;
}

/**
 * Clones an existing event without copying registrations (§10.3, §15).
 */
export async function cloneAdminEvent(
  tenantId: string,
  userId: string,
  sourceEventId: string,
  input: CloneEventInput
) {
  const sourceList = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, sourceEventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (sourceList.length === 0) {
    const error: any = new Error("Sự kiện nguồn không tồn tại");
    error.statusCode = 404;
    error.code = "EVENT_NOT_FOUND";
    throw error;
  }

  const src = sourceList[0];

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const deadline = new Date(input.registrationDeadline);

  if (endsAt.getTime() <= startsAt.getTime()) {
    const error: any = new Error("Thời gian kết thúc phải diễn ra sau thời gian bắt đầu");
    error.statusCode = 422;
    error.code = "INVALID_DATE_RANGE";
    throw error;
  }

  // Slug generation with reserved slug check (§5.1)
  let slug = resolveEventSlugOrThrow(input.slug, input.name);
  if (!slug) slug = `${src.slug}-copy-${Date.now()}`;

  const existingSlug = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(eq(schema.events.slug, slug))
    .limit(1);

  if (existingSlug.length > 0) {
    slug = `${slug}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  const ticketPrefix = input.ticketPrefix || src.ticketPrefix;

  const cloned = await db.transaction(async (tx) => {
    // 1. Create cloned event
    const [clonedEvent] = await tx
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: userId,
        name: input.name,
        slug,
        description: src.description,
        presetKey: src.presetKey,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        registrationDeadline: deadline.toISOString(),
        location: src.location,
        capacity: src.capacity,
        ticketPrefix,
        coverImageUrl: src.coverImageUrl,
        status: "DRAFT",
        formConfig: src.formConfig,
        invitationConfig: src.invitationConfig,
        landingConfig: src.landingConfig,
        brandOverride: src.brandOverride,
        lcdConfig: (() => {
          const baseLcd =
            typeof src.lcdConfig === "object" && src.lcdConfig
              ? { ...(src.lcdConfig as any) }
              : {};
          delete baseLcd.token;
          return {
            ...baseLcd,
            ...createInitialLcdConfig(
              typeof baseLcd.welcomeDurationSeconds === "number"
                ? baseLcd.welcomeDurationSeconds
                : 10,
              baseLcd.standbyMessage || `Chào mừng Quý khách đến với ${input.name}`
            ),
          };
        })(),
        registrationMode: src.registrationMode,
        slotsEnabled: src.slotsEnabled,
        companionsEnabled: src.companionsEnabled,
        allowDuplicatePhone: Boolean(src.allowDuplicatePhone),
        reminderConfig: src.reminderConfig,
        notifyOnRejection: src.notifyOnRejection,
        consentConfig: src.consentConfig,
        embedConfig: src.embedConfig,
      })
      .returning();

    // 2. Copy agencies
    const sourceAgencies = await tx
      .select()
      .from(schema.agencies)
      .where(
        and(
          eq(schema.agencies.tenantId, tenantId),
          eq(schema.agencies.eventId, sourceEventId)
        )
      );

    for (const ag of sourceAgencies) {
      await tx.insert(schema.agencies).values({
        tenantId,
        eventId: clonedEvent.id,
        name: ag.name,
        quota: ag.quota,
        isActive: ag.isActive,
      });
    }

    // 3. Copy attendee types
    const sourceAttendeeTypes = await tx
      .select()
      .from(schema.attendeeTypes)
      .where(
        and(
          eq(schema.attendeeTypes.tenantId, tenantId),
          eq(schema.attendeeTypes.eventId, sourceEventId)
        )
      );

    for (const at of sourceAttendeeTypes) {
      await tx.insert(schema.attendeeTypes).values({
        tenantId,
        eventId: clonedEvent.id,
        code: at.code,
        name: at.name,
        colorHex: at.colorHex,
        quota: at.quota,
        publicSelectable: at.publicSelectable,
        receptionNote: at.receptionNote,
        sortOrder: at.sortOrder,
        isActive: at.isActive,
      });
    }

    // 4. Copy time slots if any
    const sourceSlots = await tx
      .select()
      .from(schema.eventTimeSlots)
      .where(
        and(
          eq(schema.eventTimeSlots.tenantId, tenantId),
          eq(schema.eventTimeSlots.eventId, sourceEventId)
        )
      );

    for (const sl of sourceSlots) {
      await tx.insert(schema.eventTimeSlots).values({
        tenantId,
        eventId: clonedEvent.id,
        label: sl.label,
        startsAt: sl.startsAt,
        endsAt: sl.endsAt,
        capacity: sl.capacity,
        sortOrder: sl.sortOrder,
        isActive: sl.isActive,
      });
    }

    // NOTE: Registrations, Invites, and Deliveries are deliberately NOT copied (§10.3, §15)

    return clonedEvent;
  });

  // Record audit log (§9.1, §12.4)
  await logAudit({
    tenantId,
    actorUserId: userId,
    action: "event.clone",
    entityType: "event",
    entityId: cloned.id,
    detail: {
      sourceEventId,
      sourceSlug: src.slug,
      clonedSlug: cloned.slug,
      clonedName: cloned.name,
    },
  });

  invalidateHostCache(cloned.slug);

  return cloned;
}

/**
 * Updates an event with validation and lock checks (§10.3, §19.2, §15).
 */
export async function updateAdminEvent(
  tenantId: string,
  userId: string,
  eventId: string,
  input: UpdateEventInput
) {
  const existingList = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (existingList.length === 0) {
    const error: any = new Error("Sự kiện không tồn tại");
    error.statusCode = 404;
    error.code = "EVENT_NOT_FOUND";
    throw error;
  }

  const existing = existingList[0];

  // Count registrations
  const regCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.tenantId, tenantId),
        eq(schema.registrations.eventId, eventId)
      )
    );
  const totalRegistrations = Number(regCount[0]?.count) || 0;

  // RULE §19.2, §15: Template Lock check once event has opened (OPEN/CLOSED) and has registrations
  if ((existing.status === "OPEN" || existing.status === "CLOSED") && totalRegistrations > 0) {
    const oldInv = (existing.invitationConfig as Record<string, any>) || {};
    const newInv = (input.invitationConfig as Record<string, any>) || {};
    const oldTemplateId = oldInv.templateId || null;
    const newTemplateId = newInv.templateId;
    const oldMode = oldInv.templateMode === "CUSTOM_IMAGE" ? "CUSTOM_IMAGE" : "SYSTEM";
    const newMode =
      newInv.templateMode !== undefined
        ? newInv.templateMode === "CUSTOM_IMAGE"
          ? "CUSTOM_IMAGE"
          : "SYSTEM"
        : oldMode;

    const customBgChanged =
      newInv.customBackgroundUrl !== undefined &&
      (newInv.customBackgroundUrl || null) !== (oldInv.customBackgroundUrl || null);
    const customLayoutChanged =
      newInv.customLayout !== undefined &&
      JSON.stringify(normalizeCustomInvitationLayout(newInv.customLayout)) !==
        JSON.stringify(normalizeCustomInvitationLayout(oldInv.customLayout));

    if (
      input.invitationConfig !== undefined &&
      ((newTemplateId && newTemplateId !== oldTemplateId) ||
        newMode !== oldMode ||
        customBgChanged ||
        customLayoutChanged)
    ) {
      const error: any = new Error(
        "Mẫu thiệp đã bị khoá vì sự kiện đã mở đăng ký và có người đăng ký. Vui lòng dùng luồng đổi mẫu có tạo lại thiệp và gửi lại email."
      );
      error.statusCode = 422;
      error.code = "TEMPLATE_LOCKED";
      throw error;
    }

    // Slug and ticket prefix cannot be changed once OPEN (§10.3)
    if (input.slug && input.slug !== existing.slug) {
      const error: any = new Error("Không thể thay đổi slug khi sự kiện đã mở đăng ký");
      error.statusCode = 422;
      error.code = "EVENT_LOCKED_FIELD";
      throw error;
    }

    if (input.ticketPrefix && input.ticketPrefix !== existing.ticketPrefix) {
      const error: any = new Error("Không thể thay đổi tiền tố mã vé khi sự kiện đã mở đăng ký");
      error.statusCode = 422;
      error.code = "EVENT_LOCKED_FIELD";
      throw error;
    }
  }

  // Check when moving from DRAFT to OPEN (§10.3)
  if (input.status === "OPEN" && existing.status !== "OPEN") {
    // Check open events limit (§17.9)
    const limitCheck = await checkOpenEventsLimit(tenantId, eventId);
    if (!limitCheck.allowed) {
      const error: any = new Error(
        `Đã đạt hạn mức tối đa (${limitCheck.max} sự kiện đang mở) của gói dịch vụ.`
      );
      error.statusCode = 422;
      error.code = "PLAN_EVENT_LIMIT";
      throw error;
    }
    // Check at least 1 active agency
    const activeAgencies = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.agencies)
      .where(
        and(
          eq(schema.agencies.tenantId, tenantId),
          eq(schema.agencies.eventId, eventId),
          eq(schema.agencies.isActive, true)
        )
      );

    if (Number(activeAgencies[0]?.count || 0) === 0) {
      const error: any = new Error("Sự kiện phải có ít nhất 1 Sàn đang hoạt động để mở đăng ký");
      error.statusCode = 422;
      error.code = "MISSING_REQUIRED_AGENCY";
      throw error;
    }

    // Check time slots if slotsEnabled
    const isSlotsEnabled =
      input.slotsEnabled !== undefined ? input.slotsEnabled : existing.slotsEnabled;
    if (isSlotsEnabled) {
      const activeSlots = await db
        .select({ count: sql<number>`count(*)` })
        .from(schema.eventTimeSlots)
        .where(
          and(
            eq(schema.eventTimeSlots.tenantId, tenantId),
            eq(schema.eventTimeSlots.eventId, eventId),
            eq(schema.eventTimeSlots.isActive, true)
          )
        );
      if (Number(activeSlots[0]?.count || 0) === 0) {
        const error: any = new Error("Sự kiện bật khung giờ phải có ít nhất 1 khung giờ hoạt động");
        error.statusCode = 422;
        error.code = "MISSING_TIME_SLOT";
        throw error;
      }
    }

    // Check invite list if INVITE_ONLY
    const regMode = input.registrationMode || existing.registrationMode;
    if (regMode === "INVITE_ONLY" && !input.confirmImportLater) {
      const invites = await db
        .select({ count: sql<number>`count(*)` })
        .from(schema.inviteListEntries)
        .where(
          and(
            eq(schema.inviteListEntries.tenantId, tenantId),
            eq(schema.inviteListEntries.eventId, eventId)
          )
        );
      if (Number(invites[0]?.count || 0) === 0) {
        const error: any = new Error(
          "Chế độ chỉ khách trong danh sách mời yêu cầu nhập danh sách mời hoặc xác nhận sẽ nhập sau"
        );
        error.statusCode = 422;
        error.code = "INVITE_LIST_REQUIRED";
        throw error;
      }
    }
  }

  // Update object
  const updateData: any = {
    updatedAt: new Date().toISOString(),
  };

  if (input.name !== undefined) updateData.name = input.name;
  if (input.slug !== undefined) {
    updateData.slug = resolveEventSlugOrThrow(input.slug, existing.name);
  }
  if (input.description !== undefined) updateData.description = input.description;
  if (input.startsAt !== undefined) updateData.startsAt = new Date(input.startsAt).toISOString();
  if (input.endsAt !== undefined) updateData.endsAt = new Date(input.endsAt).toISOString();
  if (input.registrationDeadline !== undefined)
    updateData.registrationDeadline = new Date(input.registrationDeadline).toISOString();
  if (input.location !== undefined) updateData.location = input.location;
  if (input.capacity !== undefined) updateData.capacity = input.capacity;
  if (input.ticketPrefix !== undefined) updateData.ticketPrefix = input.ticketPrefix;
  if (input.coverImageUrl !== undefined) updateData.coverImageUrl = input.coverImageUrl;
  if (input.brandOverride !== undefined) {
    if (input.brandOverride === null) {
      updateData.brandOverride = null;
    } else if (typeof input.brandOverride === "object") {
      updateData.brandOverride = validateAndNormalizeBrandConfig(
        input.brandOverride,
        (existing.brandOverride as Record<string, any> | null) || null
      );
    }
  }
  if (input.landingConfig !== undefined) updateData.landingConfig = input.landingConfig;
  if (input.formConfig !== undefined) updateData.formConfig = input.formConfig;
  if (input.invitationConfig !== undefined) {
    const rawInv = (input.invitationConfig || {}) as EventInvitationConfig;
    updateData.invitationConfig =
      rawInv.templateMode === "CUSTOM_IMAGE"
        ? {
            ...rawInv,
            templateMode: "CUSTOM_IMAGE",
            customBackgroundUrl: rawInv.customBackgroundUrl || null,
            customLayout: normalizeCustomInvitationLayout(rawInv.customLayout),
          }
        : {
            ...rawInv,
            templateMode: "SYSTEM",
          };
  }
  if (input.lcdConfig !== undefined) {
    const prevLcd =
      typeof existing.lcdConfig === "object" && existing.lcdConfig ? (existing.lcdConfig as any) : {};
    const nextLcd =
      typeof input.lcdConfig === "object" && input.lcdConfig ? { ...(input.lcdConfig as any) } : {};
    delete nextLcd.token;
    delete nextLcd.tokenHash;
    const mergedLcd: Record<string, any> = {
      ...prevLcd,
      ...nextLcd,
    };
    if (!mergedLcd.tokenHash && !mergedLcd.token && !mergedLcd.tokenRevokedAt) {
      const initLcd = createInitialLcdConfig(
        typeof mergedLcd.welcomeDurationSeconds === "number"
          ? mergedLcd.welcomeDurationSeconds
          : 10,
        mergedLcd.standbyMessage || ""
      );
      mergedLcd.tokenHash = initLcd.tokenHash;
      mergedLcd.tokenRotatedAt = initLcd.tokenRotatedAt;
    }
    updateData.lcdConfig = mergedLcd;
  }
  if (input.status !== undefined) updateData.status = input.status;
  if (input.registrationMode !== undefined) updateData.registrationMode = input.registrationMode;
  if (input.slotsEnabled !== undefined) updateData.slotsEnabled = input.slotsEnabled;
  if (input.companionsEnabled !== undefined) updateData.companionsEnabled = input.companionsEnabled;
  if (input.allowDuplicatePhone !== undefined) {
    updateData.allowDuplicatePhone = Boolean(input.allowDuplicatePhone);
  }
  if (input.reminderConfig !== undefined) updateData.reminderConfig = input.reminderConfig;
  if (input.embedConfig !== undefined) updateData.embedConfig = input.embedConfig;
  if (input.consentConfig !== undefined && typeof input.consentConfig === "object" && input.consentConfig) {
    const prevConsent = ((existing.consentConfig as any) || {}) as Record<string, any>;
    const checkboxLabel =
      typeof input.consentConfig.checkboxLabel === "string" && input.consentConfig.checkboxLabel.trim()
        ? input.consentConfig.checkboxLabel.trim()
        : typeof prevConsent.checkboxLabel === "string" && prevConsent.checkboxLabel.trim()
        ? prevConsent.checkboxLabel.trim()
        : DEFAULT_CONSENT_CHECKBOX_LABEL;
    const textVersion =
      typeof input.consentConfig.textVersion === "string" && input.consentConfig.textVersion.trim()
        ? input.consentConfig.textVersion.trim()
        : typeof prevConsent.textVersion === "string" && prevConsent.textVersion.trim()
        ? prevConsent.textVersion.trim()
        : DEFAULT_CONSENT_TEXT_VERSION;
    updateData.consentConfig = {
      textVersion,
      checkboxLabel,
    };
  }
  if (input.notifyOnRejection !== undefined) updateData.notifyOnRejection = input.notifyOnRejection;

  const [updatedEvent] = await db
    .update(schema.events)
    .set(updateData)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .returning();

  // Record audit log (§9.1, §12.4)
  await logAudit({
    tenantId,
    actorUserId: userId,
    action: "event.update",
    entityType: "event",
    entityId: eventId,
    detail: {
      status: input.status,
      changedFields: Object.keys(input),
      previousStatus: existing.status,
    },
  });

  invalidateHostCache(existing.slug);
  if (updatedEvent?.slug && updatedEvent.slug !== existing.slug) {
    invalidateHostCache(updatedEvent.slug);
  }

  return updatedEvent;
}

/**
 * 4-step Admin Template Change flow after event OPEN (§19.2, API #10):
 * 1) Validates new templateId
 * 2) Updates events.invitationConfig.templateId + re-renders cards for all active registrations
 * 3) Optionally queues/sends INVITATION emails to active registrations (required for full completion §19.2)
 * 4) Supports instant revert back to previousTemplateId inside the same Admin session + audit log.
 */
export async function changeEventTemplate(params: {
  tenantId: string;
  userId: string;
  eventId: string;
  templateId?: string | null;
  invitationConfig?: Partial<EventInvitationConfig>;
  previousInvitationConfig?: EventInvitationConfig | null;
  resendEmails: boolean;
  isRevert?: boolean;
}): Promise<{
  previousTemplateId: string | null;
  previousInvitationConfig: EventInvitationConfig;
  newTemplateId: string;
  newTemplateKey: string;
  newInvitationConfig: EventInvitationConfig;
  reRenderedCount: number;
  queuedEmailCount: number;
  activeRegistrationCount: number;
}> {
  const {
    tenantId,
    userId,
    eventId,
    templateId,
    invitationConfig: incomingInvConfig,
    previousInvitationConfig: revertToConfig,
    resendEmails,
    isRevert = false,
  } = params;

  const [event] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (!event) {
    const error: any = new Error("Sự kiện không tồn tại");
    error.statusCode = 404;
    error.code = "EVENT_NOT_FOUND";
    throw error;
  }

  const prevInvConfig = (
    typeof event.invitationConfig === "object" && event.invitationConfig
      ? event.invitationConfig
      : {}
  ) as EventInvitationConfig;
  let previousTemplateId: string | null = prevInvConfig.templateId || null;
  if (!previousTemplateId) {
    const [defaultTmpl] = await db
      .select({ id: schema.invitationTemplates.id })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.isActive, true))
      .orderBy(schema.invitationTemplates.sortOrder)
      .limit(1);
    previousTemplateId = defaultTmpl?.id || null;
  }

  const isTargetCustom =
    isRevert && revertToConfig
      ? revertToConfig.templateMode === "CUSTOM_IMAGE"
      : incomingInvConfig?.templateMode === "CUSTOM_IMAGE";

  let targetTemplate: { id: string; key: string } | null = null;
  if (!isTargetCustom) {
    const lookupTemplateId =
      (isRevert && revertToConfig?.templateId) || templateId || previousTemplateId;
    if (!lookupTemplateId) {
      const error: any = new Error("Vui lòng chọn mẫu thiệp mới");
      error.statusCode = 422;
      error.code = "TEMPLATE_ID_REQUIRED";
      throw error;
    }

    const [foundTemplate] = await db
      .select({ id: schema.invitationTemplates.id, key: schema.invitationTemplates.key })
      .from(schema.invitationTemplates)
      .where(
        and(
          eq(schema.invitationTemplates.id, lookupTemplateId),
          eq(schema.invitationTemplates.isActive, true)
        )
      )
      .limit(1);

    if (!foundTemplate) {
      const error: any = new Error("Mẫu thiệp không tồn tại hoặc không hoạt động");
      error.statusCode = 422;
      error.code = "TEMPLATE_NOT_FOUND";
      throw error;
    }
    targetTemplate = foundTemplate;
  }

  const nextInvConfig: EventInvitationConfig =
    isRevert && revertToConfig
      ? revertToConfig.templateMode === "CUSTOM_IMAGE"
        ? {
            ...revertToConfig,
            templateMode: "CUSTOM_IMAGE",
            customLayout: normalizeCustomInvitationLayout(revertToConfig.customLayout),
          }
        : {
            ...revertToConfig,
            templateMode: "SYSTEM",
            templateId: targetTemplate?.id || revertToConfig.templateId || previousTemplateId,
          }
      : isTargetCustom
      ? {
          ...prevInvConfig,
          ...incomingInvConfig,
          templateMode: "CUSTOM_IMAGE",
          customBackgroundUrl:
            incomingInvConfig?.customBackgroundUrl !== undefined
              ? incomingInvConfig.customBackgroundUrl
              : prevInvConfig.customBackgroundUrl || null,
          customLayout: normalizeCustomInvitationLayout(
            incomingInvConfig?.customLayout || prevInvConfig.customLayout
          ),
        }
      : {
          ...prevInvConfig,
          templateMode: "SYSTEM",
          templateId: targetTemplate!.id,
        };

  const nowIso = new Date().toISOString();
  const [updatedEvent] = await db
    .update(schema.events)
    .set({
      invitationConfig: nextInvConfig,
      updatedAt: nowIso,
    })
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .returning();

  const [tenantRow] = await db
    .select({ brandConfig: schema.tenants.brandConfig })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);
  const effectiveDomain = await getEffectiveEventDomainInfo(event.id, event.slug);

  const [agencyRows, attendeeTypeRows, slotRows, activeRegs] = await Promise.all([
    db.select().from(schema.agencies).where(eq(schema.agencies.eventId, eventId)),
    db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, eventId)),
    db.select().from(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.eventId, eventId)),
    db
      .select()
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          eq(schema.registrations.eventId, eventId),
          sql`${schema.registrations.status} not in ('CANCELLED', 'REJECTED')`
        )
      ),
  ]);

  const agencyMap = new Map(agencyRows.map((a) => [a.id, a.name]));
  const typeMap = new Map(attendeeTypeRows.map((t) => [t.id, t.name]));
  const slotMap = new Map(slotRows.map((s) => [s.id, s.label]));

  let reRenderedCount = 0;
  let queuedEmailCount = 0;
  const batchTs = Date.now();

  for (const reg of activeRegs) {
    if (reg.ticketCode && reg.ticketSignature) {
      const rendered = await renderRegistrationInvitationCard({
        registration: reg,
        event: updatedEvent || event,
        agencyName: agencyMap.get(reg.agencyId) || "Khách mời",
        attendeeTypeName: typeMap.get(reg.attendeeTypeId) || "Khách",
        timeSlotLabel: reg.timeSlotId ? slotMap.get(reg.timeSlotId) : undefined,
        effectiveBaseUrl: effectiveDomain.baseUrl,
        tenantBrandConfig: tenantRow?.brandConfig || null,
        upload: true,
      });

      if (rendered.imageUrl) {
        await db
          .update(schema.registrations)
          .set({ invitationImageUrl: rendered.imageUrl, updatedAt: new Date().toISOString() })
          .where(eq(schema.registrations.id, reg.id));
      }
      reRenderedCount++;

      if (resendEmails && reg.email && reg.email.trim()) {
        const emailLogId = randomUUID();
        await db.insert(schema.emailLogs).values({
          id: emailLogId,
          tenantId,
          registrationId: reg.id,
          eventId,
          type: "INVITATION",
          toEmail: reg.email,
          subject: `Thiệp mời (cập nhật): ${event.name} — Mã vé ${reg.ticketCode}`,
          status: "QUEUED",
          sentBy: "ADMIN",
        });

        await enqueueJob({
          tenantId,
          type: "SEND_EMAIL",
          payload: {
            registrationId: reg.id,
            type: "INVITATION",
            sentBy: "ADMIN",
            emailLogId,
          },
          dedupeKey: `template_change:${eventId}:${reg.id}:${batchTs}`,
        });
        queuedEmailCount++;
      }
    }
  }

  const resolvedNewTemplateId = targetTemplate?.id || nextInvConfig.templateId || "";
  const resolvedNewTemplateKey =
    nextInvConfig.templateMode === "CUSTOM_IMAGE"
      ? "custom-image"
      : targetTemplate?.key || "navy-sang-trong";

  await logAudit({
    tenantId,
    actorUserId: userId,
    action: isRevert ? "invitation.template.revert" : "invitation.template.change",
    entityType: "event",
    entityId: eventId,
    detail: {
      previousTemplateId,
      previousTemplateMode: prevInvConfig.templateMode || "SYSTEM",
      newTemplateId: resolvedNewTemplateId,
      newTemplateKey: resolvedNewTemplateKey,
      newTemplateMode: nextInvConfig.templateMode || "SYSTEM",
      reRenderedCount,
      queuedEmailCount,
      resendEmails,
    },
  });

  return {
    previousTemplateId,
    previousInvitationConfig: prevInvConfig,
    newTemplateId: resolvedNewTemplateId,
    newTemplateKey: resolvedNewTemplateKey,
    newInvitationConfig: nextInvConfig,
    reRenderedCount,
    queuedEmailCount,
    activeRegistrationCount: activeRegs.length,
  };
}

/**
 * Calculates Dashboard and KPI statistics (§10.4, §18.10).
 * Implements 3 big numbers: Đã đăng ký / Đã đến / Chưa đến, plus detailed breakdowns.
 */
export async function getAdminEventStats(
  tenantId: string,
  eventId: string,
  options?: { maskPhones?: boolean }
) {
  const eventList = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (eventList.length === 0) {
    return null;
  }

  const event = eventList[0];

  // 1. Overall registration and check-in counts (§10.4)
  // Đã đăng ký = REGISTERED hoặc CHECKED_IN (không tính PENDING_APPROVAL, REJECTED, CANCELLED, EXPIRED)
  const regCounts = await db
    .select({
      registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))`,
      registeredPeople: sql<number>`coalesce(sum(1 + coalesce(${schema.registrations.plannedGuestCount}, 0)) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN')), 0)`,
      checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')`,
      pendingApproval: sql<number>`count(*) filter (where ${schema.registrations.status} = 'PENDING_APPROVAL')`,
      rejected: sql<number>`count(*) filter (where ${schema.registrations.status} = 'REJECTED')`,
      totalCheckedInParty: sql<number>`coalesce(sum(${schema.registrations.checkedInPartySize}) filter (where ${schema.registrations.status} = 'CHECKED_IN'), 0)`,
    })
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.tenantId, tenantId),
        eq(schema.registrations.eventId, eventId)
      )
    );

  const stats = regCounts[0] || {
    registered: 0,
    registeredPeople: 0,
    checkedIn: 0,
    pendingApproval: 0,
    rejected: 0,
    totalCheckedInParty: 0,
  };

  const registered = Number(stats.registered) || 0;
  const registeredPeople = Number(stats.registeredPeople) || registered;
  const checkedIn = Number(stats.checkedIn) || 0;
  const notArrived = registered - checkedIn;
  const attendanceRatePct =
    registered > 0 ? Math.round((checkedIn / registered) * 1000) / 10 : null;
  const checkedInPeople = Number(stats.totalCheckedInParty) || checkedIn;

  // 2. By Agency Report (§10.4, §15)
  // A table, each agency 1 row: Sàn | Đã đăng ký | Đã đến | Tỉ lệ đến (%)
  // Đã đăng ký = REGISTERED hoặc CHECKED_IN.
  // Tỉ lệ = Đã đến / Đã đăng ký * 100 (1 decimal), null khi Đã đăng ký = 0 (hiển thị '—')
  const agencyList = await db
    .select()
    .from(schema.agencies)
    .where(
      and(
        eq(schema.agencies.tenantId, tenantId),
        eq(schema.agencies.eventId, eventId)
      )
    )
    .orderBy(schema.agencies.name);

  const byAgency = [];
  for (const ag of agencyList) {
    const agStats = await db
      .select({
        registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))`,
        registeredPeople: sql<number>`coalesce(sum(1 + coalesce(${schema.registrations.plannedGuestCount}, 0)) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN')), 0)`,
        checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')`,
        checkedInPeople: sql<number>`coalesce(sum(coalesce(${schema.registrations.checkedInPartySize}, 1)) filter (where ${schema.registrations.status} = 'CHECKED_IN'), 0)`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          eq(schema.registrations.eventId, eventId),
          eq(schema.registrations.agencyId, ag.id)
        )
      );

    const agReg = Number(agStats[0]?.registered) || 0;
    const agRegPeople = Number(agStats[0]?.registeredPeople) || agReg;
    const agCheck = Number(agStats[0]?.checkedIn) || 0;
    const agCheckPeople = Number(agStats[0]?.checkedInPeople) || agCheck;
    const agRate = agReg > 0 ? Math.round((agCheck / agReg) * 1000) / 10 : null;

    byAgency.push({
      agencyId: ag.id,
      agencyName: ag.name,
      registered: agReg,
      registeredPeople: agRegPeople,
      checkedIn: agCheck,
      checkedInPeople: agCheckPeople,
      attendanceRatePct: agRate,
    });
  }

  // 3. By Attendee Type
  const attendeeTypeList = await db
    .select()
    .from(schema.attendeeTypes)
    .where(
      and(
        eq(schema.attendeeTypes.tenantId, tenantId),
        eq(schema.attendeeTypes.eventId, eventId)
      )
    )
    .orderBy(schema.attendeeTypes.sortOrder);

  const byAttendeeType = [];
  for (const at of attendeeTypeList) {
    const atStats = await db
      .select({
        registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))`,
        registeredPeople: sql<number>`coalesce(sum(1 + coalesce(${schema.registrations.plannedGuestCount}, 0)) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN')), 0)`,
        checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')`,
        checkedInPeople: sql<number>`coalesce(sum(coalesce(${schema.registrations.checkedInPartySize}, 1)) filter (where ${schema.registrations.status} = 'CHECKED_IN'), 0)`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          eq(schema.registrations.eventId, eventId),
          eq(schema.registrations.attendeeTypeId, at.id)
        )
      );

    const atReg = Number(atStats[0]?.registered) || 0;
    const atCheck = Number(atStats[0]?.checkedIn) || 0;
    byAttendeeType.push({
      id: at.id,
      code: at.code,
      name: at.name,
      colorHex: at.colorHex,
      quota: at.quota,
      registered: atReg,
      registeredPeople: Number(atStats[0]?.registeredPeople) || atReg,
      checkedIn: atCheck,
      checkedInPeople: Number(atStats[0]?.checkedInPeople) || atCheck,
    });
  }

  // 4. By Time Slot
  const slotList = await db
    .select()
    .from(schema.eventTimeSlots)
    .where(
      and(
        eq(schema.eventTimeSlots.tenantId, tenantId),
        eq(schema.eventTimeSlots.eventId, eventId)
      )
    )
    .orderBy(schema.eventTimeSlots.sortOrder);

  const byTimeSlot = [];
  for (const sl of slotList) {
    const slStats = await db
      .select({
        registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))`,
        registeredPeople: sql<number>`coalesce(sum(1 + coalesce(${schema.registrations.plannedGuestCount}, 0)) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN')), 0)`,
        checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')`,
        checkedInPeople: sql<number>`coalesce(sum(coalesce(${schema.registrations.checkedInPartySize}, 1)) filter (where ${schema.registrations.status} = 'CHECKED_IN'), 0)`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          eq(schema.registrations.eventId, eventId),
          eq(schema.registrations.timeSlotId, sl.id)
        )
      );

    const slReg = Number(slStats[0]?.registered) || 0;
    const slCheck = Number(slStats[0]?.checkedIn) || 0;
    byTimeSlot.push({
      id: sl.id,
      label: sl.label,
      capacity: sl.capacity,
      registered: slReg,
      registeredPeople: Number(slStats[0]?.registeredPeople) || slReg,
      checkedIn: slCheck,
      checkedInPeople: Number(slStats[0]?.checkedInPeople) || slCheck,
    });
  }

  // 5. Email Logs stats
  const emailLogStats = await db
    .select({
      total: sql<number>`count(*)`,
      sent: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'SENT')`,
      failed: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'FAILED')`,
      bounced: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'BOUNCED')`,
    })
    .from(schema.emailLogs)
    .where(
      and(
        eq(schema.emailLogs.tenantId, tenantId),
        eq(schema.emailLogs.eventId, eventId)
      )
    );

  const emailStats = {
    total: Number(emailLogStats[0]?.total) || 0,
    sent: Number(emailLogStats[0]?.sent) || 0,
    failed: Number(emailLogStats[0]?.failed) || 0,
    bounced: Number(emailLogStats[0]?.bounced) || 0,
  };

  // 6. Recent check-ins list (#12, §10.4)
  const recentCheckinRows = await db
    .select({
      id: schema.registrations.id,
      ticketCode: schema.registrations.ticketCode,
      fullName: schema.registrations.fullName,
      phone: schema.registrations.phone,
      checkedInAt: schema.registrations.checkedInAt,
      checkinMethod: schema.registrations.checkinMethod,
      checkedInPartySize: schema.registrations.checkedInPartySize,
      agencyName: schema.agencies.name,
      attendeeTypeName: schema.attendeeTypes.name,
      attendeeColor: schema.attendeeTypes.colorHex,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(
      schema.attendeeTypes,
      eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id)
    )
    .where(
      and(
        eq(schema.registrations.tenantId, tenantId),
        eq(schema.registrations.eventId, eventId),
        eq(schema.registrations.status, "CHECKED_IN")
      )
    )
    .orderBy(desc(schema.registrations.checkedInAt))
    .limit(15);

  const recentCheckins = recentCheckinRows.map((row) => {
    const cleanPhone = String(row.phone || "");
    const phoneDisplay = options?.maskPhones ? maskPhone(cleanPhone) : cleanPhone;
    return {
      id: row.id,
      ticketCode: row.ticketCode || "—",
      fullName: row.fullName,
      phone: phoneDisplay,
      phoneMasked: phoneDisplay,
      agencyName: row.agencyName || "Khách tự do",
      attendeeTypeName: row.attendeeTypeName || "Khách",
      attendeeColor: row.attendeeColor || "#0A2969",
      checkedInAt: row.checkedInAt,
      checkinMethod: row.checkinMethod || "MANUAL",
      checkedInPartySize: row.checkedInPartySize ?? 1,
    };
  });

  // 7. Check-in timeline by hour in Asia/Ho_Chi_Minh (#12 charts)
  const timelineRows = await db
    .select({
      checkedInAt: schema.registrations.checkedInAt,
      checkedInPartySize: schema.registrations.checkedInPartySize,
    })
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.tenantId, tenantId),
        eq(schema.registrations.eventId, eventId),
        eq(schema.registrations.status, "CHECKED_IN")
      )
    );

  const hourFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  });

  const timelineMap = new Map<
    string,
    { bucketKey: string; label: string; count: number; people: number }
  >();

  for (const r of timelineRows) {
    if (!r.checkedInAt) continue;
    const d = new Date(r.checkedInAt);
    if (isNaN(d.getTime())) continue;
    const parts = Object.fromEntries(hourFmt.formatToParts(d).map((p) => [p.type, p.value]));
    const bucketKey = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:00`;
    const label = `${parts.hour}:00 (${parts.day}/${parts.month})`;
    const prev = timelineMap.get(bucketKey) || { bucketKey, label, count: 0, people: 0 };
    prev.count += 1;
    prev.people += Number(r.checkedInPartySize) || 1;
    timelineMap.set(bucketKey, prev);
  }

  const checkinTimeline = Array.from(timelineMap.values()).sort((a, b) =>
    a.bucketKey.localeCompare(b.bucketKey)
  );

  // 8. Integration deliveries status summary (#12, §25.8)
  const [integrationRow] = await db
    .select({
      enabled: schema.eventIntegrations.enabled,
      destinationUrl: schema.eventIntegrations.destinationUrl,
    })
    .from(schema.eventIntegrations)
    .where(
      and(
        eq(schema.eventIntegrations.tenantId, tenantId),
        eq(schema.eventIntegrations.eventId, eventId)
      )
    )
    .limit(1);

  const [deliveryAgg] = await db
    .select({
      total: sql<number>`count(*)::int`,
      sent: sql<number>`count(*) filter (where ${schema.integrationDeliveries.status} = 'SENT')::int`,
      queued: sql<number>`count(*) filter (where ${schema.integrationDeliveries.status} = 'QUEUED')::int`,
      failed: sql<number>`count(*) filter (where ${schema.integrationDeliveries.status} = 'FAILED')::int`,
    })
    .from(schema.integrationDeliveries)
    .where(
      and(
        eq(schema.integrationDeliveries.tenantId, tenantId),
        eq(schema.integrationDeliveries.eventId, eventId)
      )
    );

  const deliveryItems = await db
    .select({
      id: schema.integrationDeliveries.id,
      eventKind: schema.integrationDeliveries.eventKind,
      status: schema.integrationDeliveries.status,
      attempts: schema.integrationDeliveries.attempts,
      lastError: schema.integrationDeliveries.lastError,
      sentAt: schema.integrationDeliveries.sentAt,
      createdAt: schema.integrationDeliveries.createdAt,
      registrationId: schema.integrationDeliveries.registrationId,
      fullName: schema.registrations.fullName,
      ticketCode: schema.registrations.ticketCode,
    })
    .from(schema.integrationDeliveries)
    .leftJoin(
      schema.registrations,
      eq(schema.integrationDeliveries.registrationId, schema.registrations.id)
    )
    .where(
      and(
        eq(schema.integrationDeliveries.tenantId, tenantId),
        eq(schema.integrationDeliveries.eventId, eventId)
      )
    )
    .orderBy(desc(schema.integrationDeliveries.createdAt))
    .limit(15);

  const [systemPushEnabled, planInfo] = await Promise.all([
    isSystemDataPushEnabled(),
    getTenantPlanLimits(tenantId),
  ]);
  const dataPushEnabled = systemPushEnabled && planInfo.featureFlags.integrationsEnabled;

  const integrationDeliveries = {
    enabled: Boolean(integrationRow?.enabled),
    dataPushEnabled,
    destinationUrl: integrationRow?.destinationUrl || "",
    total: Number(deliveryAgg?.total) || 0,
    sent: Number(deliveryAgg?.sent) || 0,
    queued: Number(deliveryAgg?.queued) || 0,
    failed: Number(deliveryAgg?.failed) || 0,
    lastError: deliveryItems.find((i) => i.status === "FAILED")?.lastError || null,
    items: deliveryItems,
  };

  // 9. Operational readiness for 1-day-before Dashboard banner (§18.15) + §5.6 capacity/branding chiêu bán
  const [
    assignedRecepRow,
    fallbackDownloadRow,
    effectiveUrls,
    effectiveCap,
    rejectionStats,
    poweredBy,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.eventAssignments)
      .innerJoin(schema.users, eq(schema.eventAssignments.userId, schema.users.id))
      .where(
        and(
          eq(schema.eventAssignments.tenantId, tenantId),
          eq(schema.eventAssignments.eventId, eventId),
          eq(schema.users.isActive, true),
          or(
            eq(schema.eventAssignments.assignmentRole, "RECEPTIONIST"),
            eq(schema.users.role, "RECEPTIONIST")
          )
        )
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.tenantId, tenantId),
          eq(schema.auditLogs.entityType, "event"),
          eq(schema.auditLogs.entityId, eventId),
          eq(schema.auditLogs.action, "event.fallback_list.download")
        )
      ),
    getEffectiveEventDomainInfo(event.id, event.slug),
    getEffectiveEventCapacity(tenantId, event.capacity, eventId),
    getEventRejectionCount(eventId),
    resolvePoweredByBranding(tenantId, eventId),
  ]);

  const capacityPct =
    effectiveCap && effectiveCap > 0
      ? Math.min(100, Math.round((registeredPeople / effectiveCap) * 100))
      : null;

  return {
    registered,
    registeredPeople,
    checkedIn,
    notArrived,
    attendanceRatePct,
    checkedInPeople,
    pendingApprovals: Number(stats.pendingApproval) || 0,
    rejected: Number(stats.rejected) || 0,
    byAgency,
    byAttendeeType,
    byTimeSlot,
    emailStats,
    recentCheckins,
    checkinTimeline,
    integrationDeliveries,
    featureFlags: planInfo.featureFlags,
    capacityUsage: {
      effectiveCap,
      bookedPeople: registeredPeople,
      pct: capacityPct,
      rejectedCount: rejectionStats.rejectedCount,
      lastRejectedAt: rejectionStats.lastRejectedAt,
    },
    poweredBy: {
      visible: poweredBy.visible,
      text: poweredBy.text,
    },
    operationalReadiness: {
      assignedReceptionistsCount: Number(assignedRecepRow[0]?.count || 0),
      fallbackListDownloaded: Number(fallbackDownloadRow[0]?.count || 0) > 0,
      landingUrl: effectiveUrls.landingUrl,
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Builds an Excel file with 2 sheets per §10.4:
 * Sheet 1: "Đăng ký"
 * Sheet 2: "Báo cáo theo Sàn"
 */
export async function exportEventExcelBuffer(tenantId: string, eventId: string): Promise<Buffer> {
  const eventList = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (eventList.length === 0) {
    throw new Error("Sự kiện không tồn tại");
  }

  const event = eventList[0];

  // Fetch all registrations with joined tables
  const rows = await db
    .select({
      id: schema.registrations.id,
      ticketCode: schema.registrations.ticketCode,
      fullName: schema.registrations.fullName,
      phone: schema.registrations.phone,
      email: schema.registrations.email,
      status: schema.registrations.status,
      registrationSource: schema.registrations.registrationSource,
      plannedGuestCount: schema.registrations.plannedGuestCount,
      checkedInPartySize: schema.registrations.checkedInPartySize,
      checkinMethod: schema.registrations.checkinMethod,
      checkedInAt: schema.registrations.checkedInAt,
      approvedAt: schema.registrations.approvedAt,
      createdAt: schema.registrations.createdAt,
      customFields: schema.registrations.customFields,
      agencyName: schema.agencies.name,
      attendeeTypeName: schema.attendeeTypes.name,
      timeSlotLabel: schema.eventTimeSlots.label,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .leftJoin(schema.eventTimeSlots, eq(schema.registrations.timeSlotId, schema.eventTimeSlots.id))
    .where(
      and(
        eq(schema.registrations.tenantId, tenantId),
        eq(schema.registrations.eventId, eventId)
      )
    )
    .orderBy(schema.registrations.createdAt);

  // Status mapping to clear Vietnamese text (§18.2)
  const statusLabels: Record<string, string> = {
    REGISTERED: "Đã có vé",
    CHECKED_IN: "Đã check-in",
    PENDING_APPROVAL: "Chờ duyệt",
    REJECTED: "Đã từ chối",
    CANCELLED: "Đã huỷ",
    EXPIRED: "Hết hạn",
  };

  const sourceLabels: Record<string, string> = {
    PUBLIC: "Công khai",
    WALK_IN: "Tại quầy",
    ADMIN_IMPORT: "Danh sách mời",
  };

  // Collect enabled custom fields from formConfig (#18)
  const formCfg = (event.formConfig as Record<string, any>) || {};
  const configuredCustomFields: Array<{ key: string; label: string; enabled?: boolean }> =
    Array.isArray(formCfg.customFields)
      ? formCfg.customFields.filter((f: any) => f && f.key && f.enabled !== false)
      : [];

  const customFieldKeysSeen = new Set(configuredCustomFields.map((f) => String(f.key)));
  const extraCustomKeys: Array<{ key: string; label: string }> = [];
  for (const r of rows) {
    const cf = r.customFields as Record<string, any> | null;
    if (cf && typeof cf === "object") {
      for (const k of Object.keys(cf)) {
        if (!customFieldKeysSeen.has(k)) {
          customFieldKeysSeen.add(k);
          extraCustomKeys.push({ key: k, label: k });
        }
      }
    }
  }
  const allCustomFields = [
    ...configuredCustomFields.map((f) => ({ key: String(f.key), label: String(f.label || f.key) })),
    ...extraCustomKeys,
  ];

  // Fetch latest consent states per registrationId from registration_consents (#18, §25.9, GÓI U5)
  const regIds = rows.map((r) => r.id);
  const consentMap = new Map<
    string,
    { PRIVACY_POLICY?: boolean; EVENT_PROCESSING?: boolean }
  >();
  if (regIds.length > 0) {
    const consentRows = await db
      .select({
        registrationId: schema.registrationConsents.registrationId,
        purposeKey: schema.registrationConsents.purposeKey,
        granted: schema.registrationConsents.granted,
        createdAt: schema.registrationConsents.createdAt,
      })
      .from(schema.registrationConsents)
      .where(
        and(
          eq(schema.registrationConsents.tenantId, tenantId),
          inArray(schema.registrationConsents.registrationId, regIds)
        )
      )
      .orderBy(asc(schema.registrationConsents.createdAt));

    for (const c of consentRows) {
      if (!c.registrationId) continue;
      const entry = consentMap.get(c.registrationId) || {};
      const key = String(c.purposeKey);
      if (key === "PRIVACY_POLICY" || key === "EVENT_PROCESSING") {
        entry[key] = Boolean(c.granted);
      }
      consentMap.set(c.registrationId, entry);
    }
  }

  const formatConsentStatus = (val: boolean | undefined) => {
    if (val === true) return "Đã đồng ý";
    if (val === false) return "Không / Rút lại";
    return "—";
  };

  const baseHeaders = new Set([
    "STT",
    "Mã vé",
    "Họ tên",
    "Số điện thoại",
    "Email",
    "Sàn",
    "Loại người tham dự",
    "Khung giờ",
    "Người đi cùng dự kiến",
    "Tổng người dự kiến đã đến",
    "Trạng thái",
    "Nguồn đăng ký",
    "Giờ đăng ký",
    "Giờ duyệt",
    "Giờ check-in",
    "Kênh check-in",
  ]);

  // Sheet 1: "Đăng ký"
  const sheet1Data = rows.map((r, idx) => {
    const rowObj: Record<string, any> = {
      STT: idx + 1,
      "Mã vé": r.ticketCode || "—",
      "Họ tên": r.fullName,
      "Số điện thoại": r.phone,
      Email: r.email || "—",
      Sàn: r.agencyName || "Khách tự do",
      "Loại người tham dự": r.attendeeTypeName || "Khách",
      "Khung giờ": r.timeSlotLabel || "—",
      "Người đi cùng dự kiến": r.plannedGuestCount ?? 0,
      "Tổng người dự kiến đã đến":
        r.status === "CHECKED_IN" && r.checkedInPartySize != null ? r.checkedInPartySize : "",
      "Trạng thái": statusLabels[r.status] || r.status,
      "Nguồn đăng ký": sourceLabels[r.registrationSource] || r.registrationSource,
      "Giờ đăng ký": r.createdAt ? formatVietnamTimestamp(r.createdAt) : "—",
      "Giờ duyệt": r.approvedAt ? formatVietnamTimestamp(r.approvedAt) : "—",
      "Giờ check-in": r.checkedInAt ? formatVietnamTimestamp(r.checkedInAt) : "—",
      "Kênh check-in": r.checkinMethod
        ? r.checkinMethod === "QR"
          ? "Quét mã QR"
          : "Thủ công"
        : "—",
    };

    const regCustom = (r.customFields as Record<string, any>) || {};
    for (const cf of allCustomFields) {
      const colName = baseHeaders.has(cf.label) ? `${cf.label} (${cf.key})` : cf.label;
      const val = regCustom[cf.key];
      rowObj[colName] =
        val !== undefined && val !== null && String(val).trim() !== "" ? String(val) : "—";
    }

    const consents = consentMap.get(r.id) || {};
    rowObj["Đồng ý Chính sách quyền riêng tư (PRIVACY_POLICY)"] = formatConsentStatus(
      consents.PRIVACY_POLICY ?? consents.EVENT_PROCESSING
    );

    return rowObj;
  });

  // Sheet 2: "Báo cáo theo Sàn" (§10.4, §15)
  // Sàn | Đã đăng ký | Đã đến | Tỉ lệ đến (%)
  const stats = await getAdminEventStats(tenantId, eventId);
  const byAgency = stats?.byAgency || [];

  let totalRegistered = 0;
  let totalCheckedIn = 0;

  const sheet2Data = byAgency.map((item) => {
    totalRegistered += item.registered;
    totalCheckedIn += item.checkedIn;
    return {
      Sàn: item.agencyName,
      "Đã đăng ký": item.registered,
      "Đã đến": item.checkedIn,
      "Tỉ lệ đến (%)": item.attendanceRatePct !== null ? `${item.attendanceRatePct}%` : "—",
    };
  });

  const totalRatePct =
    totalRegistered > 0
      ? `${Math.round((totalCheckedIn / totalRegistered) * 1000) / 10}%`
      : "—";

  sheet2Data.push({
    Sàn: "Tổng",
    "Đã đăng ký": totalRegistered,
    "Đã đến": totalCheckedIn,
    "Tỉ lệ đến (%)": totalRatePct,
  });

  // Create workbook with SheetJS
  const workbook = XLSX.utils.book_new();

  const ws1 = XLSX.utils.json_to_sheet(sheet1Data);
  XLSX.utils.book_append_sheet(workbook, ws1, "Đăng ký");

  const ws2 = XLSX.utils.json_to_sheet(sheet2Data);
  XLSX.utils.book_append_sheet(workbook, ws2, "Báo cáo theo Sàn");

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  return buffer;
}
