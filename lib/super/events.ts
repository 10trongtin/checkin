import { and, asc, desc, eq, ilike, inArray, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { escapeHtml } from "@/lib/email/composer";
import { resolveEmailSettings, sendEmailWithProvider } from "@/lib/email/service";
import { invalidateHostCache } from "@/lib/saas/host";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { slugify } from "@/lib/admin/events";
import { approveRegistration, rejectRegistration } from "@/lib/registration/approval";
import {
  cancelRegistration,
  reissueRegistrationTicket,
  adminManualCheckin,
  updateRegistrationPartySize,
} from "@/lib/admin/registrations";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function createSuperEventError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

async function notifyTenantAdminsAboutEventAction(params: {
  tenantId: string;
  subject: string;
  headline: string;
  bodyLines: string[];
}): Promise<{ attempted: number; sent: number; failed: number; notifiedEmails: string[] }> {
  const [tenant] = await db
    .select({ name: schema.tenants.name, contactEmail: schema.tenants.contactEmail })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, params.tenantId))
    .limit(1);

  const tenantAdmins = await db
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.tenantId, params.tenantId),
        eq(schema.users.role, "ADMIN"),
        eq(schema.users.isActive, true)
      )
    );

  const recipients = new Set<string>();
  for (const a of tenantAdmins) {
    if (a.email) recipients.add(a.email.trim().toLowerCase());
  }
  if (tenant?.contactEmail) {
    recipients.add(tenant.contactEmail.trim().toLowerCase());
  }

  const notifiedEmails = Array.from(recipients);
  const result = { attempted: notifiedEmails.length, sent: 0, failed: 0, notifiedEmails };
  if (notifiedEmails.length === 0) return result;

  try {
    const sysEmail = await resolveEmailSettings(null);
    const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#0f172a">
      <h2 style="color:#0A2969;margin-top:0">${escapeHtml(params.headline)}</h2>
      <p>Tổ chức: <strong>${escapeHtml(tenant?.name || "Tổ chức của bạn")}</strong></p>
      ${params.bodyLines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}
      <p style="font-size:12px;color:#64748b">Thông báo tự động từ hệ thống quản trị nền tảng — mọi thao tác đều được lưu trong Nhật ký kiểm toán (Audit Log).</p>
    </div>`;
    const text = `${params.headline}\n${params.bodyLines.join("\n")}`;

    for (const email of notifiedEmails) {
      try {
        await sendEmailWithProvider(
          {
            to: email,
            fromName: sysEmail.fromName,
            fromEmail: sysEmail.fromEmail,
            replyTo: sysEmail.replyTo || undefined,
            subject: params.subject,
            html,
            text,
          },
          sysEmail
        );
        result.sent++;
      } catch {
        result.failed++;
      }
    }
  } catch {
    result.failed = notifiedEmails.length;
  }

  return result;
}

export interface ListSuperEventsQuery {
  search?: string;
  tenantId?: string;
  status?: string;
  sortBy?: "createdAt" | "startsAt";
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export async function listSuperEvents(query: ListSuperEventsQuery = {}) {
  const conds: any[] = [];
  if (query.tenantId) {
    conds.push(eq(schema.events.tenantId, query.tenantId));
  }
  if (query.status && query.status !== "ALL") {
    conds.push(eq(schema.events.status, query.status as any));
  } else {
    conds.push(ne(schema.events.status, "DELETED"));
  }

  if (query.search?.trim()) {
    const term = `%${query.search.trim()}%`;
    conds.push(
      or(
        ilike(schema.events.name, term),
        ilike(schema.events.slug, term),
        ilike(schema.events.location, term),
        ilike(schema.tenants.name, term),
        ilike(schema.tenants.slug, term)
      )
    );
  }

  const orderCol = query.sortBy === "startsAt" ? schema.events.startsAt : schema.events.createdAt;
  const orderExpr = query.sortDir === "asc" ? asc(orderCol) : desc(orderCol);

  const allMatched = await db
    .select({
      id: schema.events.id,
      tenantId: schema.events.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      name: schema.events.name,
      slug: schema.events.slug,
      startsAt: schema.events.startsAt,
      endsAt: schema.events.endsAt,
      location: schema.events.location,
      capacity: schema.events.capacity,
      status: schema.events.status,
      registrationMode: schema.events.registrationMode,
      cancelledAt: schema.events.cancelledAt,
      cancelReason: schema.events.cancelReason,
      cancelledReason: schema.events.cancelledReason,
      closedReason: schema.events.closedReason,
      deletedAt: schema.events.deletedAt,
      deleteReason: schema.events.deleteReason,
      restoreDeadlineAt: schema.events.restoreDeadlineAt,
      createdAt: schema.events.createdAt,
    })
    .from(schema.events)
    .innerJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(orderExpr);

  const [countsByStatus] = await db
    .select({
      allNonDeleted: sql<number>`count(*) filter (where ${schema.events.status} <> 'DELETED')::int`,
      draft: sql<number>`count(*) filter (where ${schema.events.status} = 'DRAFT')::int`,
      open: sql<number>`count(*) filter (where ${schema.events.status} = 'OPEN')::int`,
      closed: sql<number>`count(*) filter (where ${schema.events.status} = 'CLOSED')::int`,
      cancelled: sql<number>`count(*) filter (where ${schema.events.status} = 'CANCELLED')::int`,
      archived: sql<number>`count(*) filter (where ${schema.events.status} = 'ARCHIVED')::int`,
      deleted: sql<number>`count(*) filter (where ${schema.events.status} = 'DELETED')::int`,
    })
    .from(schema.events)
    .where(query.tenantId ? eq(schema.events.tenantId, query.tenantId) : undefined);

  const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
  const total = allMatched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, query.page || 1));
  const slice = allMatched.slice((page - 1) * pageSize, page * pageSize);

  const eventIds = slice.map((e) => e.id);
  const regAggRows =
    eventIds.length > 0
      ? await db
          .select({
            eventId: schema.registrations.eventId,
            total: sql<number>`count(*)::int`,
            registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))::int`,
            checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')::int`,
            pendingApproval: sql<number>`count(*) filter (where ${schema.registrations.status} = 'PENDING_APPROVAL')::int`,
            cancelled: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CANCELLED')::int`,
          })
          .from(schema.registrations)
          .where(inArray(schema.registrations.eventId, eventIds))
          .groupBy(schema.registrations.eventId)
      : [];

  const statsMap = new Map(regAggRows.map((r) => [r.eventId, r]));

  return {
    events: slice.map((ev) => {
      const s = statsMap.get(ev.id) || {
        total: 0,
        registered: 0,
        checkedIn: 0,
        pendingApproval: 0,
        cancelled: 0,
      };
      return {
        ...ev,
        canRestore:
          ev.status === "DELETED" &&
          Boolean(ev.restoreDeadlineAt && new Date(ev.restoreDeadlineAt).getTime() > Date.now()),
        canHardDelete:
          ev.status === "DELETED" &&
          Boolean(ev.restoreDeadlineAt && new Date(ev.restoreDeadlineAt).getTime() <= Date.now()),
        stats: s,
      };
    }),
    total,
    page,
    pageSize,
    totalPages,
    countsByStatus: countsByStatus || {
      allNonDeleted: 0,
      draft: 0,
      open: 0,
      closed: 0,
      cancelled: 0,
      archived: 0,
      deleted: 0,
    },
  };
}

export async function getSuperEventDetail(
  actorUserId: string,
  eventId: string,
  options?: { regSearch?: string; regStatus?: string; agencyId?: string },
  ip?: string | null
) {
  const [ev] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!ev) {
    throw createSuperEventError("Sự kiện không tồn tại.", 404, "EVENT_NOT_FOUND");
  }

  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      slug: schema.tenants.slug,
      status: schema.tenants.status,
      contactEmail: schema.tenants.contactEmail,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, ev.tenantId))
    .limit(1);

  const [agencies, attendeeTypes, timeSlots, domains, effectiveUrls] = await Promise.all([
    db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, ev.id))
      .orderBy(asc(schema.agencies.sortOrder)),
    db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, ev.id))
      .orderBy(asc(schema.attendeeTypes.sortOrder)),
    db
      .select()
      .from(schema.eventTimeSlots)
      .where(eq(schema.eventTimeSlots.eventId, ev.id))
      .orderBy(asc(schema.eventTimeSlots.sortOrder)),
    db
      .select()
      .from(schema.eventDomains)
      .where(eq(schema.eventDomains.eventId, ev.id))
      .orderBy(desc(schema.eventDomains.isPrimary)),
    getEffectiveEventDomainInfo(ev.id, ev.slug),
  ]);

  const [regSummary] = await db
    .select({
      total: sql<number>`count(*)::int`,
      registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))::int`,
      checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')::int`,
      pendingApproval: sql<number>`count(*) filter (where ${schema.registrations.status} = 'PENDING_APPROVAL')::int`,
      cancelled: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CANCELLED')::int`,
      totalPeopleArrived: sql<number>`coalesce(sum(${schema.registrations.checkedInPartySize}) filter (where ${schema.registrations.status} = 'CHECKED_IN'), 0)::int`,
    })
    .from(schema.registrations)
    .where(eq(schema.registrations.eventId, ev.id));

  const regStatsByAgency = await db
    .select({
      agencyId: schema.registrations.agencyId,
      registeredCount: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))::int`,
      checkedInCount: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')::int`,
    })
    .from(schema.registrations)
    .where(eq(schema.registrations.eventId, ev.id))
    .groupBy(schema.registrations.agencyId);

  const agencyStatMap = new Map(regStatsByAgency.map((r) => [r.agencyId, r]));
  const agencyBreakdown = agencies.map((a) => {
    const st = agencyStatMap.get(a.id);
    const regCount = st?.registeredCount ?? 0;
    const chkCount = st?.checkedInCount ?? 0;
    return {
      agencyId: a.id,
      agencyName: a.name,
      quota: a.quota,
      registeredCount: regCount,
      checkedInCount: chkCount,
      attendanceRatePct: regCount > 0 ? Math.round((chkCount / regCount) * 1000) / 10 : null,
    };
  });

  // Registrations list with full PII (SĐT/Email) for Super Admin inspection (§10.8 Group 10)
  const regConds: any[] = [eq(schema.registrations.eventId, ev.id)];
  if (options?.regStatus && options.regStatus !== "ALL") {
    if (options.regStatus === "VALID") {
      regConds.push(inArray(schema.registrations.status, ["REGISTERED", "CHECKED_IN"]));
    } else {
      regConds.push(eq(schema.registrations.status, options.regStatus as any));
    }
  }
  if (options?.agencyId) {
    regConds.push(eq(schema.registrations.agencyId, options.agencyId));
  }
  if (options?.regSearch?.trim()) {
    const term = `%${options.regSearch.trim()}%`;
    regConds.push(
      or(
        ilike(schema.registrations.fullName, term),
        ilike(schema.registrations.phone, term),
        ilike(schema.registrations.email, term),
        ilike(schema.registrations.ticketCode, term)
      )
    );
  }

  const registrations = await db
    .select({
      id: schema.registrations.id,
      fullName: schema.registrations.fullName,
      phone: schema.registrations.phone,
      email: schema.registrations.email,
      ticketCode: schema.registrations.ticketCode,
      status: schema.registrations.status,
      registrationSource: schema.registrations.registrationSource,
      plannedGuestCount: schema.registrations.plannedGuestCount,
      checkedInPartySize: schema.registrations.checkedInPartySize,
      checkedInAt: schema.registrations.checkedInAt,
      checkinMethod: schema.registrations.checkinMethod,
      checkedInByName: schema.users.name,
      agencyId: schema.registrations.agencyId,
      agencyName: schema.agencies.name,
      attendeeTypeName: schema.attendeeTypes.name,
      timeSlotLabel: schema.eventTimeSlots.label,
      customFields: schema.registrations.customFields,
      createdAt: schema.registrations.createdAt,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .leftJoin(schema.eventTimeSlots, eq(schema.registrations.timeSlotId, schema.eventTimeSlots.id))
    .leftJoin(schema.users, eq(schema.registrations.checkedInBy, schema.users.id))
    .where(and(...regConds))
    .orderBy(desc(schema.registrations.createdAt))
    .limit(100);

  const emailLogs = await db
    .select({
      id: schema.emailLogs.id,
      registrationId: schema.emailLogs.registrationId,
      toEmail: schema.emailLogs.toEmail,
      type: schema.emailLogs.type,
      status: schema.emailLogs.status,
      sentBy: schema.emailLogs.sentBy,
      fromDomain: schema.emailLogs.fromDomain,
      errorMessage: schema.emailLogs.errorMessage,
      sentAt: schema.emailLogs.sentAt,
      createdAt: schema.emailLogs.createdAt,
    })
    .from(schema.emailLogs)
    .where(eq(schema.emailLogs.eventId, ev.id))
    .orderBy(desc(schema.emailLogs.createdAt))
    .limit(50);

  const checkinHistory = registrations
    .filter((r) => r.status === "CHECKED_IN" && r.checkedInAt)
    .sort((a, b) => (b.checkedInAt || "").localeCompare(a.checkedInAt || ""))
    .slice(0, 50);

  await logAudit({
    tenantId: ev.tenantId,
    actorUserId,
    action: "super.event.view",
    entityType: "event",
    entityId: ev.id,
    detail: { bySuperAdmin: true, eventName: ev.name, tenantSlug: tenant?.slug || null },
    ip,
  });

  // Super Admin Intervention History block (§10.8 Group 10)
  const superInterventions = await db
    .select({
      id: schema.auditLogs.id,
      action: schema.auditLogs.action,
      detail: schema.auditLogs.detail,
      ip: schema.auditLogs.ip,
      createdAt: schema.auditLogs.createdAt,
      actorName: schema.users.name,
      actorEmail: schema.users.email,
      actorRole: schema.users.role,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .where(
      and(
        eq(schema.auditLogs.entityType, "event"),
        eq(schema.auditLogs.entityId, ev.id),
        or(
          eq(schema.users.role, "SUPER_ADMIN"),
          ilike(schema.auditLogs.action, "super.event.%"),
          sql`COALESCE((${schema.auditLogs.detail}->>'bySuperAdmin')::boolean, false) = true`
        )
      )
    )
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(60);

  const regTotal = regSummary?.registered ?? 0;
  const chkTotal = regSummary?.checkedIn ?? 0;

  return {
    event: {
      ...ev,
      tenantName: tenant?.name || "",
      tenantSlug: tenant?.slug || "",
      tenantStatus: tenant?.status || "ACTIVE",
      canRestore:
        ev.status === "DELETED" &&
        Boolean(ev.restoreDeadlineAt && new Date(ev.restoreDeadlineAt).getTime() > Date.now()),
      canHardDelete:
        ev.status === "DELETED" &&
        Boolean(ev.restoreDeadlineAt && new Date(ev.restoreDeadlineAt).getTime() <= Date.now()),
    },
    effectiveUrls,
    domains,
    agencies,
    attendeeTypes,
    timeSlots,
    dashboard: {
      totalRegistrations: regSummary?.total ?? 0,
      registered: regTotal,
      checkedIn: chkTotal,
      pendingApproval: regSummary?.pendingApproval ?? 0,
      cancelled: regSummary?.cancelled ?? 0,
      totalPeopleArrived: regSummary?.totalPeopleArrived ?? 0,
      attendanceRatePct: regTotal > 0 ? Math.round((chkTotal / regTotal) * 1000) / 10 : null,
      agencyBreakdown,
    },
    registrations,
    emailLogs,
    checkinHistory,
    superInterventions,
  };
}

export async function getSuperRegistrationDetail(
  actorUserId: string,
  eventId: string,
  registrationId: string,
  ip?: string | null
) {
  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(and(eq(schema.registrations.id, registrationId), eq(schema.registrations.eventId, eventId)))
    .limit(1);

  if (!reg) {
    throw createSuperEventError("Đăng ký không tồn tại trong sự kiện này.", 404, "REGISTRATION_NOT_FOUND");
  }

  const [consents, emailLogs] = await Promise.all([
    db
      .select()
      .from(schema.registrationConsents)
      .where(eq(schema.registrationConsents.registrationId, reg.id)),
    db
      .select()
      .from(schema.emailLogs)
      .where(eq(schema.emailLogs.registrationId, reg.id))
      .orderBy(desc(schema.emailLogs.createdAt)),
  ]);

  await logAudit({
    tenantId: reg.tenantId,
    actorUserId,
    action: "super.registration.view",
    entityType: "registration",
    entityId: reg.id,
    detail: { bySuperAdmin: true, eventId: reg.eventId, ticketCode: reg.ticketCode },
    ip,
  });

  return { registration: reg, consents, emailLogs };
}

export interface SuperUpdateEventInput {
  name?: string;
  slug?: string;
  description?: string | null;
  startsAt?: string;
  endsAt?: string;
  registrationDeadline?: string;
  location?: string;
  capacity?: number | null;
  ticketPrefix?: string;
  ticketExpiresAt?: string | null;
  registrationMode?: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  slotsEnabled?: boolean;
  companionsEnabled?: boolean;
  allowDuplicatePhone?: boolean;
  formConfig?: any;
  invitationConfig?: any;
  landingConfig?: any;
  brandOverride?: any;
  lcdConfig?: any;
  reminderConfig?: any;
  notifyOnRejection?: boolean;
  consentConfig?: any;
  embedConfig?: any;
  status?: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
  reason?: string;
}

const FIELD_LABELS_VI: Record<string, string> = {
  name: "Tên sự kiện",
  slug: "Slug URL",
  description: "Mô tả",
  startsAt: "Thời gian bắt đầu",
  endsAt: "Thời gian kết thúc",
  registrationDeadline: "Hạn chót đăng ký",
  location: "Địa điểm",
  capacity: "Sức chứa",
  ticketPrefix: "Tiền tố vé",
  ticketExpiresAt: "Hạn vé",
  registrationMode: "Chế độ đăng ký",
  slotsEnabled: "Khung giờ",
  companionsEnabled: "Người đi cùng",
  allowDuplicatePhone: "Cho phép trùng SĐT",
  formConfig: "Trường đăng ký",
  invitationConfig: "Mẫu thiệp",
  landingConfig: "Nội dung landing",
  brandOverride: "Thương hiệu riêng",
  lcdConfig: "Cấu hình LCD",
  reminderConfig: "Nhắc lịch",
  notifyOnRejection: "Báo email khi từ chối",
  consentConfig: "Đồng ý dữ liệu",
  embedConfig: "Nhúng form",
};

export async function updateSuperEvent(
  actorUserId: string,
  eventId: string,
  input: SuperUpdateEventInput,
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!existing) {
    throw createSuperEventError("Sự kiện không tồn tại.", 404, "EVENT_NOT_FOUND");
  }
  if (existing.status === "DELETED") {
    throw createSuperEventError(
      "Sự kiện đang ở trạng thái DELETED. Hãy khôi phục trước khi chỉnh sửa.",
      422,
      "EVENT_DELETED"
    );
  }

  const updates: Record<string, any> = { updatedAt: new Date().toISOString() };
  const changedFields: string[] = [];
  const before: Record<string, any> = {};
  const after: Record<string, any> = {};

  if (input.name !== undefined) {
    const clean = input.name.trim();
    if (clean.length < 2 || clean.length > 200) {
      throw createSuperEventError("Tên sự kiện phải từ 2 đến 200 ký tự.", 422, "VALIDATION_ERROR");
    }
    if (clean !== existing.name) {
      before.name = existing.name;
      after.name = clean;
      changedFields.push("name");
      updates.name = clean;
    }
  }

  if (input.slug !== undefined) {
    const cleanSlug = slugify(input.slug);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug) || cleanSlug.length < 3) {
      throw createSuperEventError("Slug sự kiện không hợp lệ (tối thiểu 3 ký tự).", 422, "VALIDATION_ERROR");
    }
    if (cleanSlug !== existing.slug) {
      const [dup] = await db
        .select({ id: schema.events.id })
        .from(schema.events)
        .where(and(eq(schema.events.slug, cleanSlug), ne(schema.events.id, existing.id)))
        .limit(1);
      if (dup) {
        throw createSuperEventError("Slug sự kiện này đã tồn tại.", 409, "SLUG_TAKEN");
      }
      before.slug = existing.slug;
      after.slug = cleanSlug;
      changedFields.push("slug");
      updates.slug = cleanSlug;
    }
  }

  if (input.location !== undefined) {
    const loc = input.location.trim();
    if (!loc) throw createSuperEventError("Địa điểm không được để trống.", 422, "VALIDATION_ERROR");
    if (loc !== existing.location) {
      before.location = existing.location;
      after.location = loc;
      changedFields.push("location");
      updates.location = loc;
    }
  }

  if (input.status !== undefined && input.status !== existing.status) {
    if (!["DRAFT", "OPEN", "CLOSED", "ARCHIVED"].includes(input.status)) {
      throw createSuperEventError("Trạng thái sự kiện không hợp lệ.", 422, "VALIDATION_ERROR");
    }
    before.status = existing.status;
    after.status = input.status;
    changedFields.push("status");
    updates.status = input.status;
  }

  const nextStarts = input.startsAt !== undefined ? input.startsAt : existing.startsAt;
  const nextEnds = input.endsAt !== undefined ? input.endsAt : existing.endsAt;
  if (new Date(nextStarts).getTime() >= new Date(nextEnds).getTime()) {
    throw createSuperEventError("Thời gian kết thúc phải sau thời gian bắt đầu.", 422, "VALIDATION_ERROR");
  }

  const directFields: Array<keyof SuperUpdateEventInput> = [
    "description",
    "startsAt",
    "endsAt",
    "registrationDeadline",
    "capacity",
    "ticketPrefix",
    "ticketExpiresAt",
    "registrationMode",
    "slotsEnabled",
    "companionsEnabled",
    "allowDuplicatePhone",
    "formConfig",
    "invitationConfig",
    "landingConfig",
    "brandOverride",
    "lcdConfig",
    "reminderConfig",
    "notifyOnRejection",
    "consentConfig",
    "embedConfig",
  ];

  for (const field of directFields) {
    if (input[field] !== undefined) {
      const val =
        field === "capacity"
          ? input.capacity === null || (input.capacity as any) === ""
            ? null
            : Math.max(1, Math.floor(Number(input.capacity)))
          : input[field];
      if (JSON.stringify((existing as any)[field]) !== JSON.stringify(val)) {
        before[field] = (existing as any)[field];
        after[field] = val;
        changedFields.push(field);
        updates[field] = val;
      }
    }
  }

  if (changedFields.length === 0) {
    return {
      event: existing,
      changedFields: [],
      emailNotificationStatus: { attempted: 0, sent: 0, failed: 0, notifiedEmails: [] },
    };
  }

  const [updated] = await db
    .update(schema.events)
    .set(updates)
    .where(eq(schema.events.id, existing.id))
    .returning();

  invalidateHostCache();

  const summary = changedFields.map((f) => FIELD_LABELS_VI[f] || f).join(", ");

  await logAudit({
    tenantId: existing.tenantId,
    actorUserId,
    action: "event.update",
    entityType: "event",
    entityId: existing.id,
    detail: {
      bySuperAdmin: true,
      appliesToNewRegistrationsOnly: true,
      reason: input.reason?.trim() || null,
      summary,
      changedFields,
      before,
      after,
    },
    ip,
  });

  const emailNotificationStatus = await notifyTenantAdminsAboutEventAction({
    tenantId: existing.tenantId,
    subject: `[Thông báo] Sự kiện "${updated.name}" đã được Super Admin cập nhật`,
    headline: `Sự kiện "${updated.name}" đã được Super Admin sửa`,
    bodyLines: [
      `Sự kiện ${updated.name} đã được Super Admin sửa: ${summary}.`,
      input.reason?.trim() ? `Lý do: ${input.reason.trim()}` : "",
      "Lưu ý: Thay đổi áp dụng cho đăng ký mới; các đăng ký/vé đã phát hành trước đó được giữ nguyên.",
    ].filter(Boolean),
  });

  return {
    event: updated,
    changedFields,
    summary,
    emailNotificationStatus,
  };
}

export async function closeOrCancelSuperEvent(
  actorUserId: string,
  eventId: string,
  mode: "CLOSE" | "CANCEL",
  reason: string,
  ip?: string | null
) {
  const cleanReason = reason?.trim() || "";
  if (cleanReason.length < 5) {
    throw createSuperEventError(
      "Bắt buộc nhập lý do đóng / huỷ sự kiện (tối thiểu 5 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }

  const [existing] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!existing) {
    throw createSuperEventError("Sự kiện không tồn tại.", 404, "EVENT_NOT_FOUND");
  }
  if (existing.status === "DELETED") {
    throw createSuperEventError("Sự kiện đã bị xoá.", 422, "EVENT_DELETED");
  }

  const nowIso = new Date().toISOString();

  if (mode === "CLOSE") {
    const [updated] = await db
      .update(schema.events)
      .set({
        status: "CLOSED",
        closedReason: cleanReason,
        updatedAt: nowIso,
      })
      .where(eq(schema.events.id, existing.id))
      .returning();

    await logAudit({
      tenantId: existing.tenantId,
      actorUserId,
      action: "event.close",
      entityType: "event",
      entityId: existing.id,
      detail: {
        bySuperAdmin: true,
        previousStatus: existing.status,
        newStatus: "CLOSED",
        reason: cleanReason,
      },
      ip,
    });

    const emailNotificationStatus = await notifyTenantAdminsAboutEventAction({
      tenantId: existing.tenantId,
      subject: `[Thông báo] Sự kiện "${updated.name}" đã bị Super Admin đóng đăng ký`,
      headline: `Sự kiện "${updated.name}" đã chuyển sang trạng thái CLOSED`,
      bodyLines: [
        `Super Admin đã đóng đăng ký sự kiện "${updated.name}".`,
        `Lý do: ${cleanReason}`,
        "Các khách đã đăng ký hợp lệ vẫn giữ nguyên vé.",
      ],
    });

    return { event: updated, cancelledRegistrationsCount: 0, emailNotificationStatus };
  }

  // mode === "CANCEL": marks event CANCELLED, invalidates all issued tickets and marks active/pending registrations CANCELLED
  const { updated, cancelledCount } = await db.transaction(async (tx) => {
    const [evUpd] = await tx
      .update(schema.events)
      .set({
        status: "CANCELLED",
        cancelledAt: nowIso,
        cancelReason: cleanReason,
        cancelledReason: cleanReason,
        updatedAt: nowIso,
      })
      .where(eq(schema.events.id, existing.id))
      .returning();

    const cancelledRows = await tx
      .update(schema.registrations)
      .set({
        status: "CANCELLED",
        rejectionReason: `Sự kiện đã bị huỷ bởi Super Admin: ${cleanReason}`,
        updatedAt: nowIso,
      })
      .where(
        and(
          eq(schema.registrations.eventId, existing.id),
          inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
        )
      )
      .returning({ id: schema.registrations.id });

    return { updated: evUpd, cancelledCount: cancelledRows.length };
  });

  invalidateHostCache();

  await logAudit({
    tenantId: existing.tenantId,
    actorUserId,
    action: "event.cancel",
    entityType: "event",
    entityId: existing.id,
    detail: {
      bySuperAdmin: true,
      previousStatus: existing.status,
      newStatus: "CANCELLED",
      cancelledAt: nowIso,
      reason: cleanReason,
      cancelledRegistrationsCount: cancelledCount,
    },
    ip,
  });

  const emailNotificationStatus = await notifyTenantAdminsAboutEventAction({
    tenantId: existing.tenantId,
    subject: `[Khẩn] Sự kiện "${updated.name}" đã bị Super Admin HUỶ`,
    headline: `Sự kiện "${updated.name}" đã bị HUỶ`,
    bodyLines: [
      `Super Admin đã huỷ sự kiện "${updated.name}".`,
      `Lý do: ${cleanReason}`,
      `Toàn bộ ${cancelledCount} đăng ký / vé đã phát hành đều bị vô hiệu (CANCELLED).`,
    ],
  });

  return { event: updated, cancelledRegistrationsCount: cancelledCount, emailNotificationStatus };
}

export async function softDeleteSuperEvent(
  actorUserId: string,
  eventId: string,
  input: { reason: string; confirmName: string },
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!existing) {
    throw createSuperEventError("Sự kiện không tồn tại.", 404, "EVENT_NOT_FOUND");
  }
  if (existing.status === "DELETED") {
    throw createSuperEventError("Sự kiện đã nằm trong thùng rác (DELETED).", 422, "ALREADY_DELETED");
  }

  // §10.8 Hard rule: cannot delete an OPEN event before closing/cancelling it first (§9.3 API #47)
  if (existing.status === "OPEN") {
    throw createSuperEventError(
      "Không thể xoá sự kiện đang OPEN. Vui lòng Đóng hoặc Huỷ sự kiện trước khi xoá.",
      422,
      "EVENT_MUST_CLOSE_FIRST"
    );
  }

  const cleanReason = input.reason?.trim() || "";
  if (cleanReason.length < 5) {
    throw createSuperEventError("Bắt buộc nhập lý do xoá sự kiện (tối thiểu 5 ký tự).", 422, "REASON_REQUIRED");
  }

  if ((input.confirmName || "").trim() !== existing.name.trim()) {
    throw createSuperEventError(
      `Tên sự kiện xác nhận không khớp (yêu cầu gõ đúng: ${existing.name}).`,
      422,
      "CONFIRM_NAME_MISMATCH"
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const restoreDeadlineAt = new Date(now.getTime() + THIRTY_DAYS_MS).toISOString();

  const { updated, cancelledCount } = await db.transaction(async (tx) => {
    const [evUpd] = await tx
      .update(schema.events)
      .set({
        preDeleteStatus: existing.status,
        status: "DELETED",
        deletedAt: nowIso,
        deletedBy: actorUserId,
        deleteReason: cleanReason,
        restoreDeadlineAt,
        updatedAt: nowIso,
      })
      .where(eq(schema.events.id, existing.id))
      .returning();

    const cancelledRows = await tx
      .update(schema.registrations)
      .set({
        status: "CANCELLED",
        rejectionReason: `Sự kiện đã bị xoá mềm bởi Super Admin: ${cleanReason}`,
        updatedAt: nowIso,
      })
      .where(
        and(
          eq(schema.registrations.eventId, existing.id),
          inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
        )
      )
      .returning({ id: schema.registrations.id });

    return { updated: evUpd, cancelledCount: cancelledRows.length };
  });

  invalidateHostCache();

  await logAudit({
    tenantId: existing.tenantId,
    actorUserId,
    action: "event.delete",
    entityType: "event",
    entityId: existing.id,
    detail: {
      bySuperAdmin: true,
      softDelete: true,
      preDeleteStatus: existing.status,
      reason: cleanReason,
      confirmName: input.confirmName.trim(),
      restoreDeadlineAt,
      cancelledRegistrationsCount: cancelledCount,
    },
    ip,
  });

  const emailNotificationStatus = await notifyTenantAdminsAboutEventAction({
    tenantId: existing.tenantId,
    subject: `[Thông báo] Sự kiện "${updated.name}" đã bị Super Admin xoá mềm`,
    headline: `Sự kiện "${updated.name}" đã chuyển vào danh sách DELETED`,
    bodyLines: [
      `Super Admin đã xoá mềm sự kiện "${updated.name}".`,
      `Lý do: ${cleanReason}`,
      `Sự kiện bị ẩn khỏi Tenant Portal, ${cancelledCount} đăng ký/vé đã chuyển CANCELLED. Có thể khôi phục trong vòng 30 ngày (tới ${restoreDeadlineAt.slice(0, 10)}).`,
    ],
  });

  return { event: updated, cancelledRegistrationsCount: cancelledCount, emailNotificationStatus };
}

export async function restoreSuperEvent(
  actorUserId: string,
  eventId: string,
  reason?: string,
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!existing) {
    throw createSuperEventError("Sự kiện không tồn tại.", 404, "EVENT_NOT_FOUND");
  }
  if (existing.status !== "DELETED") {
    throw createSuperEventError("Chỉ khôi phục được sự kiện đang ở trạng thái DELETED.", 422, "EVENT_NOT_DELETED");
  }

  if (!existing.restoreDeadlineAt || new Date(existing.restoreDeadlineAt).getTime() <= Date.now()) {
    throw createSuperEventError("Đã quá thời hạn khôi phục 30 ngày của sự kiện này.", 422, "RESTORE_WINDOW_EXPIRED");
  }

  const restoredStatus: "DRAFT" | "CLOSED" | "CANCELLED" | "ARCHIVED" =
    existing.preDeleteStatus === "DRAFT" ||
    existing.preDeleteStatus === "ARCHIVED" ||
    existing.preDeleteStatus === "CANCELLED"
      ? existing.preDeleteStatus
      : "CLOSED";

  const cleanReason = reason?.trim() || "Super Admin khôi phục sự kiện trong hạn 30 ngày";
  const nowIso = new Date().toISOString();

  const [updated] = await db
    .update(schema.events)
    .set({
      status: restoredStatus,
      deletedAt: null,
      deletedBy: null,
      deleteReason: null,
      restoreDeadlineAt: null,
      preDeleteStatus: null,
      updatedAt: nowIso,
    })
    .where(eq(schema.events.id, existing.id))
    .returning();

  invalidateHostCache();

  await logAudit({
    tenantId: existing.tenantId,
    actorUserId,
    action: "event.restore",
    entityType: "event",
    entityId: existing.id,
    detail: {
      bySuperAdmin: true,
      restoredStatus,
      reason: cleanReason,
    },
    ip,
  });

  const emailNotificationStatus = await notifyTenantAdminsAboutEventAction({
    tenantId: existing.tenantId,
    subject: `[Thông báo] Sự kiện "${updated.name}" đã được Super Admin khôi phục`,
    headline: `Sự kiện "${updated.name}" đã được khôi phục (${restoredStatus})`,
    bodyLines: [
      `Super Admin đã khôi phục sự kiện "${updated.name}" về trạng thái ${restoredStatus}.`,
      `Ghi chú: ${cleanReason}`,
    ],
  });

  return { event: updated, emailNotificationStatus };
}

/**
 * Manual 2-step hard-delete of a soft-deleted event AFTER the 30-day restore window expires (§9.3 #47, §21).
 * Phase 1 has NO cron job auto-deleting soft-deleted events. Audit logs remain intact.
 */
export async function manualHardDeleteSuperEvent(
  actorUserId: string,
  eventId: string,
  input: { reason: string; confirmName: string },
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!existing) {
    throw createSuperEventError("Sự kiện không tồn tại.", 404, "EVENT_NOT_FOUND");
  }
  if (existing.status !== "DELETED") {
    throw createSuperEventError(
      "Chỉ được xoá cứng sự kiện đang ở trạng thái DELETED và đã quá hạn khôi phục 30 ngày.",
      422,
      "EVENT_NOT_DELETED"
    );
  }
  if (!existing.restoreDeadlineAt || new Date(existing.restoreDeadlineAt).getTime() > Date.now()) {
    throw createSuperEventError(
      "Chưa hết thời hạn khôi phục 30 ngày — chưa được phép xoá cứng sự kiện này.",
      422,
      "RESTORE_WINDOW_NOT_EXPIRED"
    );
  }

  const cleanReason = input.reason?.trim() || "";
  if (cleanReason.length < 5) {
    throw createSuperEventError(
      "Bắt buộc nhập lý do xoá cứng (tối thiểu 5 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }
  if ((input.confirmName || "").trim() !== existing.name.trim()) {
    throw createSuperEventError(
      `Tên sự kiện xác nhận không khớp (yêu cầu gõ đúng: ${existing.name}).`,
      422,
      "CONFIRM_NAME_MISMATCH"
    );
  }

  await db.transaction(async (tx) => {
    await tx.delete(schema.events).where(eq(schema.events.id, existing.id));
  });

  invalidateHostCache();

  await logAudit({
    tenantId: existing.tenantId,
    actorUserId,
    action: "event.hard_delete",
    entityType: "event",
    entityId: existing.id,
    detail: {
      bySuperAdmin: true,
      eventName: existing.name,
      slug: existing.slug,
      reason: cleanReason,
      confirmName: input.confirmName.trim(),
      auditLogsPreserved: true,
    },
    ip,
  });

  const emailNotificationStatus = await notifyTenantAdminsAboutEventAction({
    tenantId: existing.tenantId,
    subject: `[Thông báo] Sự kiện "${existing.name}" đã bị Super Admin xoá cứng`,
    headline: `Sự kiện "${existing.name}" đã bị xoá vĩnh viễn sau hạn 30 ngày`,
    bodyLines: [
      `Super Admin đã thực hiện xoá cứng thủ công sự kiện "${existing.name}" sau khi hết thời hạn khôi phục 30 ngày.`,
      `Lý do: ${cleanReason}`,
      "Nhật ký kiểm toán (Audit Logs) vẫn được lưu giữ nguyên vẹn.",
    ],
  });

  return { deletedEventId: existing.id, eventName: existing.name, emailNotificationStatus };
}

/**
 * Super Admin §11 registration operations across any tenant (audit + reuse of admin/registration helpers).
 */
export async function superHandleRegistrationAction(
  actorUserId: string,
  eventId: string,
  registrationId: string,
  input: {
    action: "APPROVE" | "REJECT" | "CANCEL" | "REISSUE_TICKET" | "MANUAL_CHECKIN" | "UPDATE_PARTY_SIZE";
    reason?: string;
    partySize?: number;
    resendEmail?: boolean;
  },
  ip?: string | null
) {
  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(and(eq(schema.registrations.id, registrationId), eq(schema.registrations.eventId, eventId)))
    .limit(1);

  if (!reg) {
    throw createSuperEventError("Đăng ký không tồn tại trong sự kiện này.", 404, "REGISTRATION_NOT_FOUND");
  }

  let resultPayload: any;
  switch (input.action) {
    case "APPROVE": {
      const res = await approveRegistration(reg.id, actorUserId, reg.tenantId);
      if (!res.success) {
        throw createSuperEventError(
          res.message || "Không thể duyệt đăng ký.",
          res.statusCode,
          res.code || "APPROVE_FAILED"
        );
      }
      resultPayload = { registration: res.registration };
      break;
    }
    case "REJECT": {
      const res = await rejectRegistration(reg.id, actorUserId, input.reason?.trim(), reg.tenantId);
      if (!res.success) {
        throw createSuperEventError(
          res.message || "Không thể từ chối đăng ký.",
          res.statusCode,
          res.code || "REJECT_FAILED"
        );
      }
      resultPayload = { message: res.message };
      break;
    }
    case "CANCEL": {
      resultPayload = await cancelRegistration({
        tenantId: reg.tenantId,
        actorUserId,
        registrationId: reg.id,
        reason: input.reason?.trim() || "Super Admin huỷ đăng ký",
      });
      break;
    }
    case "REISSUE_TICKET": {
      resultPayload = await reissueRegistrationTicket({
        tenantId: reg.tenantId,
        actorUserId,
        registrationId: reg.id,
      });
      break;
    }
    case "MANUAL_CHECKIN": {
      resultPayload = await adminManualCheckin({
        tenantId: reg.tenantId,
        actorUserId,
        registrationId: reg.id,
        note: input.reason?.trim() || "Super Admin check-in hộ",
      });
      break;
    }
    case "UPDATE_PARTY_SIZE": {
      const nextSize = Number(input.partySize);
      if (!Number.isInteger(nextSize) || nextSize < 1) {
        throw createSuperEventError("Số người thực tế đến phải là số nguyên >= 1.", 422, "VALIDATION_ERROR");
      }
      resultPayload = await updateRegistrationPartySize({
        tenantId: reg.tenantId,
        actorUserId,
        registrationId: reg.id,
        checkedInPartySize: nextSize,
        reason: input.reason?.trim() || "Super Admin điều chỉnh số người đến",
      });
      break;
    }
    default:
      throw createSuperEventError("Hành động không hợp lệ.", 422, "INVALID_ACTION");
  }

  await logAudit({
    tenantId: reg.tenantId,
    actorUserId,
    action: `super.registration.${input.action.toLowerCase()}`,
    entityType: "registration",
    entityId: reg.id,
    detail: {
      bySuperAdmin: true,
      eventId: reg.eventId,
      ticketCode: reg.ticketCode,
      reason: input.reason?.trim() || null,
    },
    ip,
  });

  return resultPayload;
}
