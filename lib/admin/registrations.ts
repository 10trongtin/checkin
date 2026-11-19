import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, desc, asc, sql, inArray, or, ilike, isNull } from "drizzle-orm";
import { logAudit } from "@/lib/audit/log";
import { deleteFileFromStorage } from "@/lib/storage";
import { getAdminContext, requireRole, requireEventAccess, type UserRole } from "@/lib/auth/context";
import { maskPhone, verifyAndCheckIn } from "@/lib/checkin/service";
import { generateTicketCode } from "@/lib/ticket/code";
import { signTicket } from "@/lib/ticket/crypto";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import { enqueueJob } from "@/lib/jobs/queue";
import { sendRegistrationEmail } from "@/lib/email/service";
import { getSuppressedEmailSetForTenant, normalizeEmailAddress } from "@/lib/email/suppressions";
import { DEFAULT_CONSENT_PURPOSES, DEFAULT_CONSENT_TEXT_VERSION } from "@/lib/presets";
import { hashConsentText, normalizePhone } from "@/lib/registration/validation";
import { lcdBus } from "@/lib/lcd/events";

export function maskEmail(email?: string | null): string {
  if (!email) return "";
  const parts = email.split("@");
  if (parts.length !== 2) return "***@***";
  return `${parts[0].slice(0, 1)}***@${parts[1]}`;
}

export async function requireRegistrationAccess(
  request: NextRequest,
  registrationId: string,
  allowedRoles: UserRole[]
) {
  const ctx = await getAdminContext(request);
  requireRole(ctx, allowedRoles);

  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, ctx.tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const error: any = new Error("Không tìm thấy hồ sơ đăng ký");
    error.statusCode = 404;
    error.code = "REGISTRATION_NOT_FOUND";
    throw error;
  }

  await requireEventAccess(ctx, reg.eventId, allowedRoles);
  return { ctx, registration: reg };
}

export async function hardDeleteRegistration(
  tenantId: string,
  actorUserId: string,
  registrationId: string
) {
  // 1. Fetch registration
  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const error: any = new Error("Không tìm thấy thông tin đăng ký.");
    error.statusCode = 404;
    error.code = "REGISTRATION_NOT_FOUND";
    throw error;
  }

  // 2. Clean up storage files (avatar & invitation card) if present (§12.4)
  if (reg.avatarUrl) {
    try {
      const urlParts = reg.avatarUrl.split("path=");
      const storagePath = urlParts.length > 1 ? decodeURIComponent(urlParts[1]) : reg.avatarUrl;
      await deleteFileFromStorage("avatars", storagePath);
    } catch (e) {
      console.warn("[STORAGE_CLEANUP] Could not delete avatar file:", e);
    }
  }

  if (reg.ticketCode) {
    try {
      await deleteFileFromStorage("invitations", `tenants/${tenantId}/events/${reg.eventId}/${reg.ticketCode}.png`);
      await deleteFileFromStorage(
        "invitations",
        `tenants/${tenantId}/events/${reg.eventId}/invitations/Thiep-moi-${reg.ticketCode}.png`
      );
    } catch (e) {
      console.warn("[STORAGE_CLEANUP] Could not delete ticket file:", e);
    }
  }

  // 3. Delete associated database records in safe foreign key sequence
  await db
    .delete(schema.registrationConsents)
    .where(
      and(
        eq(schema.registrationConsents.tenantId, tenantId),
        eq(schema.registrationConsents.registrationId, registrationId)
      )
    );

  await db
    .delete(schema.integrationDeliveries)
    .where(
      and(
        eq(schema.integrationDeliveries.tenantId, tenantId),
        eq(schema.integrationDeliveries.registrationId, registrationId)
      )
    );

  await db
    .delete(schema.emailLogs)
    .where(
      and(
        eq(schema.emailLogs.tenantId, tenantId),
        eq(schema.emailLogs.registrationId, registrationId)
      )
    );

  // If this registration was linked to an invite entry, reset invite entry to INVITED (§25.4)
  if (reg.inviteEntryId) {
    await db
      .update(schema.inviteListEntries)
      .set({ status: "INVITED", registrationId: null })
      .where(
        and(
          eq(schema.inviteListEntries.id, reg.inviteEntryId),
          eq(schema.inviteListEntries.tenantId, tenantId)
        )
      );
  }

  // Delete registration record
  await db
    .delete(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    );

  // 4. Record irreversible audit log (§12.4)
  await logAudit({
    tenantId,
    actorUserId,
    action: "registration.delete",
    entityType: "registration",
    entityId: registrationId,
    detail: {
      fullName: reg.fullName,
      phone: reg.phone,
      email: reg.email,
      ticketCode: reg.ticketCode || null,
      eventId: reg.eventId,
    },
  });

  return { success: true };
}

/**
 * Soft-deletes a registration into Trash (§28.5, API #51).
 * Keeps row in DB with deletedAt + deletedBy for 30-day 1-click restore.
 */
export async function softDeleteRegistration(
  tenantId: string,
  actorUserId: string,
  registrationId: string
) {
  const existing = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId),
        isNull(schema.registrations.deletedAt)
      )
    )
    .limit(1);

  if (existing.length === 0) {
    const error: any = new Error("Không tìm thấy hồ sơ đăng ký để xoá");
    error.statusCode = 404;
    error.code = "REGISTRATION_NOT_FOUND";
    throw error;
  }

  const reg = existing[0];
  const nowIso = new Date().toISOString();

  await db
    .update(schema.registrations)
    .set({
      deletedAt: nowIso,
      deletedBy: actorUserId,
      updatedAt: nowIso,
    })
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    );

  await logAudit({
    tenantId,
    actorUserId,
    action: "registration.soft_delete",
    entityType: "registration",
    entityId: registrationId,
    detail: {
      fullName: reg.fullName,
      ticketCode: reg.ticketCode || null,
      eventId: reg.eventId,
      deletedAt: nowIso,
    },
  });

  return { success: true, softDeleted: true, deletedAt: nowIso };
}

/**
 * API #11: Paginated list of registrations for an event (§9.3, §11).
 * ADMIN / EVENT_MANAGER / VIEWER receive full phone/email;
 * RECEPTIONIST receives masked last 3 digits phone & masked email.
 */
export async function listEventRegistrations(params: {
  tenantId: string;
  eventId: string;
  viewerRole: UserRole;
  search?: string;
  agencyId?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const {
    tenantId,
    eventId,
    viewerRole,
    search,
    agencyId,
    status,
    page = 1,
    pageSize = 20,
  } = params;

  const isMaskedRole = viewerRole === "RECEPTIONIST";
  const safePage = Math.max(1, Number.isFinite(page) ? page : 1);
  const safePageSize = Math.min(100, Math.max(1, Number.isFinite(pageSize) ? pageSize : 20));
  const offset = (safePage - 1) * safePageSize;

  const conditions: any[] = [
    eq(schema.registrations.tenantId, tenantId),
    eq(schema.registrations.eventId, eventId),
    isNull(schema.registrations.deletedAt),
  ];

  if (agencyId) {
    conditions.push(eq(schema.registrations.agencyId, agencyId));
  }
  if (status === "VALID") {
    conditions.push(inArray(schema.registrations.status, ["REGISTERED", "CHECKED_IN"]));
  } else if (status) {
    conditions.push(eq(schema.registrations.status, status as any));
  }
  if (search && search.trim()) {
    const q = search.trim();
    const pattern = `%${q}%`;
    const normPhone = normalizePhone(q);
    const searchClauses: any[] = [
      ilike(schema.registrations.fullName, pattern),
      ilike(schema.registrations.phone, pattern),
      ilike(schema.registrations.ticketCode, pattern),
    ];
    if (normPhone.valid && normPhone.normalized !== q) {
      searchClauses.push(ilike(schema.registrations.phone, `%${normPhone.normalized}%`));
    }
    if (!isMaskedRole) {
      searchClauses.push(ilike(schema.registrations.email, pattern));
    }
    conditions.push(or(...searchClauses));
  }

  const whereClause = and(...conditions);

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(schema.registrations)
    .where(whereClause);

  const rows = await db
    .select({
      reg: schema.registrations,
      agencyName: schema.agencies.name,
      attendeeTypeName: schema.attendeeTypes.name,
      attendeeTypeColorHex: schema.attendeeTypes.colorHex,
      timeSlotLabel: schema.eventTimeSlots.label,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .leftJoin(schema.eventTimeSlots, eq(schema.registrations.timeSlotId, schema.eventTimeSlots.id))
    .where(whereClause)
    .orderBy(desc(schema.registrations.createdAt))
    .limit(safePageSize)
    .offset(offset);

  const regIds = rows.map((r) => r.reg.id);
  const consentsByReg = new Map<
    string,
    Array<{
      id: string;
      purposeKey: string;
      granted: boolean;
      textVersion: string;
      source: string;
      ip: string | null;
      createdAt: string;
    }>
  >();
  const latestEmailByReg = new Map<
    string,
    { id: string; type: string; status: string; sentAt: string | null; errorMessage: string | null }
  >();

  if (regIds.length > 0) {
    const [consentRows, emailRows] = await Promise.all([
      db
        .select()
        .from(schema.registrationConsents)
        .where(
          and(
            eq(schema.registrationConsents.tenantId, tenantId),
            inArray(schema.registrationConsents.registrationId, regIds)
          )
        )
        .orderBy(desc(schema.registrationConsents.createdAt)),
      db
        .select()
        .from(schema.emailLogs)
        .where(
          and(
            eq(schema.emailLogs.tenantId, tenantId),
            inArray(schema.emailLogs.registrationId, regIds)
          )
        )
        .orderBy(desc(schema.emailLogs.createdAt)),
    ]);

    for (const c of consentRows) {
      if (!c.registrationId) continue;
      const list = consentsByReg.get(c.registrationId) || [];
      list.push({
        id: c.id,
        purposeKey: String(c.purposeKey),
        granted: c.granted,
        textVersion: c.textVersion,
        source: c.source,
        ip: c.ip || null,
        createdAt: c.createdAt,
      });
      consentsByReg.set(c.registrationId, list);
    }

    for (const e of emailRows) {
      if (!e.registrationId) continue;
      if (!latestEmailByReg.has(e.registrationId)) {
        latestEmailByReg.set(e.registrationId, {
          id: e.id,
          type: e.type,
          status: e.status,
          sentAt: e.sentAt,
          errorMessage: e.errorMessage,
        });
      }
    }
  }

  const suppressedEmailSet =
    regIds.length > 0 && !isMaskedRole
      ? await getSuppressedEmailSetForTenant(
          tenantId,
          rows.map((r) => r.reg.email)
        ).catch(() => new Set<string>())
      : new Set<string>();

  const items = rows.map(({ reg, agencyName, attendeeTypeName, attendeeTypeColorHex, timeSlotLabel }) => {
    const history = consentsByReg.get(reg.id) || [];
    const latestPrivacy =
      history.find((c) => c.purposeKey === "PRIVACY_POLICY") ||
      history.find((c) => c.purposeKey === "EVENT_PROCESSING") ||
      null;
    const currentConsents = {
      PRIVACY_POLICY: latestPrivacy ? latestPrivacy.granted : true,
    };
    const primaryConsent = latestPrivacy
      ? {
          id: latestPrivacy.id,
          purposeKey: "PRIVACY_POLICY" as const,
          granted: latestPrivacy.granted,
          textVersion: latestPrivacy.textVersion,
          source: latestPrivacy.source,
          ip: latestPrivacy.ip || reg.sourceIp || null,
          createdAt: latestPrivacy.createdAt,
        }
      : {
          id: reg.id,
          purposeKey: "PRIVACY_POLICY" as const,
          granted: true,
          textVersion: DEFAULT_CONSENT_TEXT_VERSION,
          source: reg.registrationSource,
          ip: reg.sourceIp || null,
          createdAt: reg.createdAt,
        };

    return {
      id: reg.id,
      eventId: reg.eventId,
      fullName: reg.fullName,
      phone: isMaskedRole ? maskPhone(reg.phone) : reg.phone,
      email: isMaskedRole ? maskEmail(reg.email) : reg.email,
      agencyId: reg.agencyId,
      agencyName: agencyName || "Khách tự do",
      attendeeTypeId: reg.attendeeTypeId,
      attendeeTypeName: attendeeTypeName || "Khách",
      attendeeTypeColorHex: attendeeTypeColorHex || "#2563EB",
      timeSlotId: reg.timeSlotId,
      timeSlotLabel: timeSlotLabel || null,
      status: reg.status,
      registrationSource: reg.registrationSource,
      ticketCode: reg.ticketCode,
      ticketVersion: reg.ticketVersion,
      invitationImageUrl: reg.invitationImageUrl,
      plannedGuestCount: reg.plannedGuestCount,
      checkedInPartySize: reg.checkedInPartySize,
      checkedInAt: reg.checkedInAt,
      checkinMethod: reg.checkinMethod,
      createdAt: reg.createdAt,
      customFields: isMaskedRole ? {} : reg.customFields,
      currentConsents,
      primaryConsent: isMaskedRole ? null : primaryConsent,
      consentHistory: isMaskedRole ? [] : [primaryConsent],
      latestEmail: isMaskedRole ? null : latestEmailByReg.get(reg.id) || null,
      emailSuppressed:
        !isMaskedRole && reg.email
          ? suppressedEmailSet.has(normalizeEmailAddress(reg.email))
          : false,
    };
  });

  return {
    items,
    total: Number(countRow?.total || 0),
    page: safePage,
    pageSize: safePageSize,
  };
}

/**
 * API #12: Cancel registration & release held capacity (§9.3).
 */
export async function cancelRegistration(params: {
  tenantId: string;
  actorUserId: string;
  registrationId: string;
  reason?: string;
}) {
  const { tenantId, actorUserId, registrationId, reason } = params;

  const updated = await db.transaction(async (tx) => {
    const [reg] = await tx
      .select()
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.id, registrationId),
          eq(schema.registrations.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!reg) {
      const err: any = new Error("Không tìm thấy hồ sơ đăng ký");
      err.statusCode = 404;
      err.code = "REGISTRATION_NOT_FOUND";
      throw err;
    }

    if (reg.status === "CHECKED_IN") {
      const err: any = new Error("Khách đã check-in, không thể huỷ đăng ký");
      err.statusCode = 422;
      err.code = "INVALID_STATUS";
      throw err;
    }
    if (reg.status === "CANCELLED" || reg.status === "REJECTED") {
      const err: any = new Error(`Đăng ký đã ở trạng thái ${reg.status}`);
      err.statusCode = 422;
      err.code = "INVALID_STATUS";
      throw err;
    }

    const nowIso = new Date().toISOString();
    const [next] = await tx
      .update(schema.registrations)
      .set({
        status: "CANCELLED",
        rejectionReason: reason?.trim() || reg.rejectionReason,
        updatedAt: nowIso,
      })
      .where(eq(schema.registrations.id, reg.id))
      .returning();

    if (reg.inviteEntryId) {
      await tx
        .update(schema.inviteListEntries)
        .set({ status: "INVITED", registrationId: null })
        .where(
          and(
            eq(schema.inviteListEntries.id, reg.inviteEntryId),
            eq(schema.inviteListEntries.tenantId, tenantId)
          )
        );
    }

    await tx.insert(schema.auditLogs).values({
      tenantId,
      actorUserId,
      action: "registration.cancel",
      entityType: "registration",
      entityId: reg.id,
      detail: {
        previousStatus: reg.status,
        ticketCode: reg.ticketCode,
        reason: reason?.trim() || null,
      },
    });

    return next;
  });

  return { registration: updated };
}

/**
 * API #12: Reissue a fresh ticketCode + HMAC signature & re-render card (§9.3).
 */
export async function reissueRegistrationTicket(params: {
  tenantId: string;
  actorUserId: string;
  registrationId: string;
}) {
  const { tenantId, actorUserId, registrationId } = params;

  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const err: any = new Error("Không tìm thấy hồ sơ đăng ký");
    err.statusCode = 404;
    err.code = "REGISTRATION_NOT_FOUND";
    throw err;
  }

  if (reg.status !== "REGISTERED") {
    const err: any = new Error(
      `Chỉ cấp lại vé cho đăng ký ở trạng thái Đã có vé (hiện tại: ${reg.status})`
    );
    err.statusCode = 422;
    err.code = "INVALID_STATUS";
    throw err;
  }

  const [event] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, reg.eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (!event) {
    const err: any = new Error("Sự kiện không tồn tại");
    err.statusCode = 404;
    err.code = "EVENT_NOT_FOUND";
    throw err;
  }

  const prefix = event.ticketPrefix || "PCT";
  let newTicketCode = "";
  for (let i = 0; i < 10; i++) {
    const candidate = generateTicketCode(prefix);
    const existing = await db
      .select({ id: schema.registrations.id })
      .from(schema.registrations)
      .where(eq(schema.registrations.ticketCode, candidate))
      .limit(1);
    if (existing.length === 0) {
      newTicketCode = candidate;
      break;
    }
  }
  if (!newTicketCode) {
    throw new Error("Không thể sinh mã vé mới duy nhất");
  }

  const newSignature = signTicket(newTicketCode, reg.eventId);
  const newVersion = (reg.ticketVersion || 1) + 1;
  const oldTicketCode = reg.ticketCode;
  const nowIso = new Date().toISOString();

  const [updated] = await db
    .update(schema.registrations)
    .set({
      ticketCode: newTicketCode,
      ticketSignature: newSignature,
      ticketVersion: newVersion,
      invitationImageUrl: null,
      updatedAt: nowIso,
    })
    .where(
      and(
        eq(schema.registrations.id, reg.id),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .returning();

  let imageUrl = `/api/public/tickets/${newTicketCode}/image`;
  try {
    const rendered = await renderRegistrationInvitationCard({
      registration: {
        ...updated,
        ticketCode: newTicketCode,
        ticketSignature: newSignature,
      },
      event,
      upload: true,
    });
    if (rendered.imageUrl) {
      imageUrl = rendered.imageUrl;
    }
    await db
      .update(schema.registrations)
      .set({ invitationImageUrl: imageUrl, updatedAt: new Date().toISOString() })
      .where(eq(schema.registrations.id, updated.id));
  } catch {
    await enqueueJob({
      tenantId,
      type: "RENDER_INVITATION",
      payload: {
        registrationId: updated.id,
        eventId: updated.eventId,
        tenantId,
      },
      dedupeKey: `render:${updated.id}:v${newVersion}`,
    });
  }

  await logAudit({
    tenantId,
    actorUserId,
    action: "ticket.reissue",
    entityType: "registration",
    entityId: updated.id,
    detail: {
      oldTicketCode,
      newTicketCode,
      ticketVersion: newVersion,
    },
  });

  return {
    registration: {
      ...updated,
      invitationImageUrl: imageUrl,
      ticketUrl: `/t/${newTicketCode}`,
    },
  };
}

/**
 * API #12: Admin manual check-in ("Check-in hộ" / Offline reconciliation §25.10).
 * Restricted to ADMIN role at route level (§9.3).
 */
export async function adminManualCheckin(params: {
  tenantId: string;
  actorUserId: string;
  registrationId: string;
  note?: string;
}) {
  const { tenantId, actorUserId, registrationId, note } = params;

  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const err: any = new Error("Không tìm thấy hồ sơ đăng ký");
    err.statusCode = 404;
    err.code = "REGISTRATION_NOT_FOUND";
    throw err;
  }

  if (reg.status === "PENDING_APPROVAL") {
    const err: any = new Error("Hồ sơ đang chờ duyệt, vui lòng duyệt trước khi check-in");
    err.statusCode = 422;
    err.code = "PENDING_APPROVAL";
    throw err;
  }
  if (reg.status === "CANCELLED" || reg.status === "REJECTED") {
    const err: any = new Error(`Không thể check-in hồ sơ ở trạng thái ${reg.status}`);
    err.statusCode = 422;
    err.code = "INVALID_STATUS";
    throw err;
  }
  if (!reg.ticketCode) {
    const err: any = new Error("Hồ sơ chưa được cấp mã vé");
    err.statusCode = 422;
    err.code = "TICKET_NOT_ISSUED";
    throw err;
  }

  const verifyResult = await verifyAndCheckIn({
    ticketCode: reg.ticketCode,
    eventId: reg.eventId,
    tenantId,
    checkedInBy: actorUserId,
    checkinMethod: "ADMIN",
    ignoreExpiry: true,
  });

  if (verifyResult.result === "ALREADY_CHECKED_IN") {
    const err: any = new Error("Khách đã check-in trước đó");
    err.statusCode = 409;
    err.code = "ALREADY_CHECKED_IN";
    throw err;
  }

  if (verifyResult.result !== "SUCCESS") {
    const err: any = new Error(verifyResult.message || "Không thể check-in hộ");
    err.statusCode = 422;
    err.code = verifyResult.result;
    throw err;
  }

  await logAudit({
    tenantId,
    actorUserId,
    action: "registration.manual_checkin",
    entityType: "registration",
    entityId: reg.id,
    detail: {
      ticketCode: reg.ticketCode,
      checkedInPartySize: verifyResult.checkedInPartySize,
      checkinMethod: "ADMIN",
      note: note?.trim() || null,
    },
  });

  return { checkin: verifyResult };
}

/**
 * API #12: Update checkedInPartySize after check-in (§9.3, §10.4, §25.6).
 * Allowed: ADMIN or assigned EVENT_MANAGER. Requires CHECKED_IN status,
 * integer checkedInPartySize >= 1, and non-empty reason; logs audit registration.party_size.change.
 */
export async function updateRegistrationPartySize(params: {
  tenantId: string;
  actorUserId: string;
  registrationId: string;
  checkedInPartySize: number;
  reason: string;
}) {
  const { tenantId, actorUserId, registrationId, checkedInPartySize, reason } = params;

  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (!cleanReason) {
    const err: any = new Error("Vui lòng nhập lý do sửa tổng người dự kiến đã đến");
    err.statusCode = 422;
    err.code = "REASON_REQUIRED";
    throw err;
  }

  if (
    typeof checkedInPartySize !== "number" ||
    !Number.isFinite(checkedInPartySize) ||
    !Number.isInteger(checkedInPartySize) ||
    checkedInPartySize < 1
  ) {
    const err: any = new Error("Tổng số người đã đến phải là số nguyên lớn hơn hoặc bằng 1");
    err.statusCode = 422;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const updated = await db.transaction(async (tx) => {
    const [reg] = await tx
      .select()
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.id, registrationId),
          eq(schema.registrations.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!reg) {
      const err: any = new Error("Không tìm thấy hồ sơ đăng ký");
      err.statusCode = 404;
      err.code = "REGISTRATION_NOT_FOUND";
      throw err;
    }

    if (reg.status !== "CHECKED_IN") {
      const err: any = new Error("Chỉ sửa được số người cho hồ sơ đã check-in");
      err.statusCode = 422;
      err.code = "INVALID_STATUS";
      throw err;
    }

    const oldPartySize = reg.checkedInPartySize;
    const nowIso = new Date().toISOString();

    const [next] = await tx
      .update(schema.registrations)
      .set({
        checkedInPartySize,
        updatedAt: nowIso,
      })
      .where(
        and(
          eq(schema.registrations.id, reg.id),
          eq(schema.registrations.tenantId, tenantId)
        )
      )
      .returning();

    await tx.insert(schema.auditLogs).values({
      tenantId,
      actorUserId,
      action: "registration.party_size.change",
      entityType: "registration",
      entityId: reg.id,
      detail: {
        ticketCode: reg.ticketCode,
        oldCheckedInPartySize: oldPartySize,
        newCheckedInPartySize: checkedInPartySize,
        changedBy: actorUserId,
        reason: cleanReason,
      },
    });

    return next;
  });

  return { registration: updated };
}

/**
 * Checks the latest granted state for a consent purpose (§25.9).
 */
export async function getLatestConsentState(
  tenantId: string,
  registrationId: string,
  purposeKey: "PRIVACY_POLICY" = "PRIVACY_POLICY"
): Promise<boolean | null> {
  const rows = await db
    .select({ granted: schema.registrationConsents.granted })
    .from(schema.registrationConsents)
    .where(
      and(
        eq(schema.registrationConsents.tenantId, tenantId),
        eq(schema.registrationConsents.registrationId, registrationId),
        eq(schema.registrationConsents.purposeKey, purposeKey)
      )
    )
    .orderBy(desc(schema.registrationConsents.createdAt))
    .limit(1);

  return rows.length > 0 ? rows[0].granted : null;
}

/**
 * API #12: Resend INVITATION / REMINDER / THANK_YOU email as ADMIN (§9.3, §25.9).
 */
export async function resendRegistrationEmail(params: {
  tenantId: string;
  actorUserId: string;
  registrationId: string;
  type: "INVITATION" | "REMINDER" | "THANK_YOU";
}) {
  const { tenantId, actorUserId, registrationId, type } = params;

  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const err: any = new Error("Không tìm thấy hồ sơ đăng ký");
    err.statusCode = 404;
    err.code = "REGISTRATION_NOT_FOUND";
    throw err;
  }

  if (!reg.email || !reg.email.trim()) {
    const err: any = new Error("Đăng ký này chưa có địa chỉ email (đăng ký tại quầy)");
    err.statusCode = 422;
    err.code = "EMAIL_REQUIRED";
    throw err;
  }

  if (type === "INVITATION" && (reg.status === "PENDING_APPROVAL" || reg.status === "CANCELLED" || reg.status === "REJECTED" || !reg.ticketCode)) {
    const err: any = new Error("Chỉ gửi lại thiệp khi hồ sơ đã được cấp vé hợp lệ");
    err.statusCode = 422;
    err.code = "TICKET_NOT_ISSUED";
    throw err;
  }

  if (type === "THANK_YOU") {
    const privacyGranted = await getLatestConsentState(tenantId, reg.id, "PRIVACY_POLICY");
    if (privacyGranted === false) {
      const err: any = new Error(
        "Người tham dự đã rút lại đồng ý Chính sách quyền riêng tư (§25.9)"
      );
      err.statusCode = 422;
      err.code = "CONSENT_WITHDRAWN";
      throw err;
    }
  }

  const sendResult = await sendRegistrationEmail({
    registrationId: reg.id,
    type,
    sentBy: "ADMIN",
  });

  await logAudit({
    tenantId,
    actorUserId,
    action: "email.resend",
    entityType: "registration",
    entityId: reg.id,
    detail: {
      type,
      emailLogId: sendResult.emailLogId,
      success: sendResult.success,
      errorMessage: sendResult.errorMessage || null,
    },
  });

  if (!sendResult.success) {
    if (
      sendResult.errorCode === "EVENT_DAILY_QUOTA_DEFERRED" ||
      sendResult.errorCode === "CUSTOM_EMAIL_PENDING_NO_FALLBACK"
    ) {
      return {
        ...sendResult,
        queued: true,
      };
    }

    const err: any = new Error(sendResult.errorMessage || "Không gửi được email");
    err.statusCode =
      sendResult.errorCode === "EMAIL_SUPPRESSED"
        ? 422
        : sendResult.errorCode === "RECIPIENT_DAILY_LIMIT"
          ? 429
          : sendResult.errorCode === "EMAIL_SENDING_PAUSED"
            ? 403
            : 502;
    err.code = sendResult.errorCode || "EMAIL_SEND_FAILED";
    throw err;
  }

  return sendResult;
}

/**
 * Records consent withdrawal by appending a new immutable row (source = ADMIN_RECORD) (§25.9).
 * - LCD_DISPLAY: immediately scrubs active welcome avatar on LCD
 * - MARKETING: stops promotional / thank-you messages
 * - EVENT_PROCESSING: executes data deletion / anonymization per §12.4/§21 while keeping withdrawal proof
 */
export async function withdrawRegistrationConsent(params: {
  tenantId: string;
  actorUserId: string;
  registrationId: string;
  purposeKey?: "PRIVACY_POLICY";
  reason?: string;
}) {
  const {
    tenantId,
    actorUserId,
    registrationId,
    purposeKey = "PRIVACY_POLICY",
    reason,
  } = params;

  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const err: any = new Error("Không tìm thấy hồ sơ đăng ký");
    err.statusCode = 404;
    err.code = "REGISTRATION_NOT_FOUND";
    throw err;
  }

  const [previousRow] = await db
    .select()
    .from(schema.registrationConsents)
    .where(
      and(
        eq(schema.registrationConsents.tenantId, tenantId),
        eq(schema.registrationConsents.registrationId, registrationId)
      )
    )
    .orderBy(desc(schema.registrationConsents.createdAt))
    .limit(1);

  const defaultPurpose = DEFAULT_CONSENT_PURPOSES[0];
  const textVersion = previousRow?.textVersion || DEFAULT_CONSENT_TEXT_VERSION;
  const textHash =
    previousRow?.textHash || hashConsentText(defaultPurpose?.label || purposeKey);

  const prevMs = previousRow ? new Date(previousRow.createdAt).getTime() : 0;
  const monotonicNowIso = new Date(
    Math.max(Date.now(), Number.isFinite(prevMs) ? prevMs + 2 : 0)
  ).toISOString();

  // Always insert a NEW row with granted = false and source = ADMIN_RECORD (never edit/delete old rows §25.9)
  const [insertedConsent] = await db
    .insert(schema.registrationConsents)
    .values({
      tenantId,
      registrationId: null,
      purposeKey: "PRIVACY_POLICY",
      granted: false,
      textVersion,
      textHash,
      source: "ADMIN_RECORD",
      createdAt: monotonicNowIso,
      updatedAt: monotonicNowIso,
    })
    .returning();

  await logAudit({
    tenantId,
    actorUserId,
    action: "consent.withdraw",
    entityType: "registration",
    entityId: reg.id,
    detail: {
      purposeKey: "PRIVACY_POLICY",
      reason: reason?.trim() || null,
      consentRecordId: insertedConsent.id,
    },
  });

  lcdBus.clearWelcomeAvatar(reg.eventId, reg.id);

  // §25.9: Withdrawing privacy policy consent triggers §12.4 personal data erasure
  await hardDeleteRegistration(tenantId, actorUserId, reg.id);
  const deletedPersonalData = true;

  return {
    consent: insertedConsent,
    deletedPersonalData,
  };
}
