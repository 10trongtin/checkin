import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { deleteFileFromStorage } from "@/lib/storage";

export type TrashItemType = "EVENT" | "REGISTRATION";

export interface TrashItemView {
  id: string;
  itemType: TrashItemType;
  name: string;
  code: string;
  tenantId: string;
  tenantName: string;
  eventId: string | null;
  eventName: string | null;
  deletedBy: string | null;
  deletedByName: string | null;
  deletedAt: string;
  daysElapsed: number;
  daysRemaining: number;
  canHardDelete: boolean;
  previousStatus: string | null;
}

const RETENTION_DAYS = 30;

function createTrashError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function computeDays(deletedAtIso: string, nowMs = Date.now()) {
  const deletedMs = new Date(deletedAtIso).getTime();
  const daysElapsed = Number.isFinite(deletedMs)
    ? Math.max(0, Math.floor((nowMs - deletedMs) / (86400 * 1000)))
    : 0;
  const daysRemaining = Math.max(0, RETENTION_DAYS - daysElapsed);
  return {
    daysElapsed,
    daysRemaining,
    canHardDelete: daysElapsed >= RETENTION_DAYS,
  };
}

export async function listTrashItems(params?: {
  tenantId?: string | null;
  itemType?: "ALL" | TrashItemType;
  q?: string | null;
}): Promise<TrashItemView[]> {
  const tenantId = params?.tenantId || null;
  const itemType = params?.itemType || "ALL";
  const q = (params?.q || "").trim().toLowerCase();
  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs - RETENTION_DAYS * 86400 * 1000).toISOString();

  const items: TrashItemView[] = [];

  if (itemType === "ALL" || itemType === "EVENT") {
    const evConditions: any[] = [eq(schema.events.status, "DELETED")];
    if (tenantId) evConditions.push(eq(schema.events.tenantId, tenantId));

    const deletedEvents = await db
      .select({
        id: schema.events.id,
        name: schema.events.name,
        slug: schema.events.slug,
        tenantId: schema.events.tenantId,
        tenantName: schema.tenants.name,
        formConfig: schema.events.formConfig,
        updatedAt: schema.events.updatedAt,
      })
      .from(schema.events)
      .innerJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
      .where(and(...evConditions))
      .orderBy(desc(schema.events.updatedAt))
      .limit(100);

    for (const ev of deletedEvents) {
      const fc = (ev.formConfig as Record<string, any>) || {};
      const deletedAt = typeof fc._deletedAt === "string" ? fc._deletedAt : ev.updatedAt;
      const deletedBy = typeof fc._deletedBy === "string" ? fc._deletedBy : null;
      const previousStatus =
        typeof fc._deletedPreviousStatus === "string" ? fc._deletedPreviousStatus : "CLOSED";
      const { daysElapsed, daysRemaining, canHardDelete } = computeDays(deletedAt, nowMs);

      items.push({
        id: ev.id,
        itemType: "EVENT",
        name: ev.name,
        code: ev.slug,
        tenantId: ev.tenantId,
        tenantName: ev.tenantName,
        eventId: ev.id,
        eventName: ev.name,
        deletedBy,
        deletedByName: null,
        deletedAt,
        daysElapsed,
        daysRemaining,
        canHardDelete,
        previousStatus,
      });
    }
  }

  if (itemType === "ALL" || itemType === "REGISTRATION") {
    const regConditions: any[] = [isNotNull(schema.registrations.deletedAt)];
    if (tenantId) regConditions.push(eq(schema.registrations.tenantId, tenantId));

    const deletedRegs = await db
      .select({
        id: schema.registrations.id,
        fullName: schema.registrations.fullName,
        ticketCode: schema.registrations.ticketCode,
        status: schema.registrations.status,
        tenantId: schema.registrations.tenantId,
        tenantName: schema.tenants.name,
        eventId: schema.registrations.eventId,
        eventName: schema.events.name,
        deletedAt: schema.registrations.deletedAt,
        deletedBy: schema.registrations.deletedBy,
      })
      .from(schema.registrations)
      .innerJoin(schema.tenants, eq(schema.registrations.tenantId, schema.tenants.id))
      .innerJoin(schema.events, eq(schema.registrations.eventId, schema.events.id))
      .where(and(...regConditions))
      .orderBy(desc(schema.registrations.deletedAt))
      .limit(100);

    for (const r of deletedRegs) {
      const deletedAt = r.deletedAt || cutoffIso;
      const { daysElapsed, daysRemaining, canHardDelete } = computeDays(deletedAt, nowMs);
      items.push({
        id: r.id,
        itemType: "REGISTRATION",
        name: r.fullName,
        code: r.ticketCode || r.id.slice(0, 8),
        tenantId: r.tenantId,
        tenantName: r.tenantName,
        eventId: r.eventId,
        eventName: r.eventName,
        deletedBy: r.deletedBy,
        deletedByName: null,
        deletedAt,
        daysElapsed,
        daysRemaining,
        canHardDelete,
        previousStatus: r.status,
      });
    }
  }

  // Resolve deletedByName in 1 lookup if needed
  const actorIds = Array.from(
    new Set(items.map((i) => i.deletedBy).filter((id): id is string => Boolean(id)))
  );
  if (actorIds.length > 0) {
    const actors = await db
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
      .from(schema.users);
    const actorMap = new Map(actors.map((a) => [a.id, a.name || a.email]));
    for (const item of items) {
      if (item.deletedBy && actorMap.has(item.deletedBy)) {
        item.deletedByName = actorMap.get(item.deletedBy) || null;
      }
    }
  }

  const filtered = q
    ? items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.code.toLowerCase().includes(q) ||
          i.tenantName.toLowerCase().includes(q)
      )
    : items;

  filtered.sort(
    (a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime()
  );

  return filtered;
}

export async function restoreTrashItem(params: {
  id: string;
  itemType: TrashItemType;
  actorUserId: string;
  actorRole: string;
  scopedTenantId?: string | null;
  ip?: string | null;
}) {
  const { id, itemType, actorUserId, actorRole, scopedTenantId, ip } = params;
  const nowIso = new Date().toISOString();

  if (itemType === "REGISTRATION") {
    const conds = [eq(schema.registrations.id, id), isNotNull(schema.registrations.deletedAt)];
    if (scopedTenantId) conds.push(eq(schema.registrations.tenantId, scopedTenantId));

    const [reg] = await db
      .select()
      .from(schema.registrations)
      .where(and(...conds))
      .limit(1);

    if (!reg) {
      throw createTrashError("Không tìm thấy đăng ký trong Thùng rác.", 404, "TRASH_ITEM_NOT_FOUND");
    }

    await db
      .update(schema.registrations)
      .set({
        deletedAt: null,
        deletedBy: null,
        updatedAt: nowIso,
      })
      .where(and(eq(schema.registrations.id, reg.id), eq(schema.registrations.tenantId, reg.tenantId)));

    await logAudit({
      tenantId: reg.tenantId,
      actorUserId,
      action: "registration.restore",
      entityType: "registration",
      entityId: reg.id,
      detail: {
        fullName: reg.fullName,
        ticketCode: reg.ticketCode,
        eventId: reg.eventId,
        restoredByRole: actorRole,
      },
      ip,
    });

    if (actorRole === "SUPER_ADMIN") {
      await db.insert(schema.tenantAnnouncements).values({
        tenantId: reg.tenantId,
        title: "Super Admin đã khôi phục hồ sơ đăng ký",
        content: `Hồ sơ "${reg.fullName}"${reg.ticketCode ? ` (${reg.ticketCode})` : ""} đã được khôi phục từ Thùng rác.`,
        isActive: true,
        createdBy: actorUserId,
      });
    }

    return { success: true, itemType: "REGISTRATION" as const, id: reg.id };
  }

  // EVENT restore
  const evConds = [eq(schema.events.id, id), eq(schema.events.status, "DELETED")];
  if (scopedTenantId) evConds.push(eq(schema.events.tenantId, scopedTenantId));

  const [ev] = await db
    .select()
    .from(schema.events)
    .where(and(...evConds))
    .limit(1);

  if (!ev) {
    throw createTrashError("Không tìm thấy sự kiện trong Thùng rác.", 404, "TRASH_ITEM_NOT_FOUND");
  }

  const fc = (ev.formConfig as Record<string, any>) || {};
  const prevStatus =
    fc._deletedPreviousStatus === "OPEN" ||
    fc._deletedPreviousStatus === "CLOSED" ||
    fc._deletedPreviousStatus === "DRAFT" ||
    fc._deletedPreviousStatus === "ARCHIVED"
      ? fc._deletedPreviousStatus
      : "CLOSED";

  const nextFc = { ...fc };
  delete nextFc._deletedAt;
  delete nextFc._deletedBy;
  delete nextFc._deletedPreviousStatus;

  await db
    .update(schema.events)
    .set({
      status: prevStatus,
      formConfig: nextFc,
      updatedAt: nowIso,
    })
    .where(and(eq(schema.events.id, ev.id), eq(schema.events.tenantId, ev.tenantId)));

  await logAudit({
    tenantId: ev.tenantId,
    actorUserId,
    action: "event.restore",
    entityType: "event",
    entityId: ev.id,
    detail: {
      name: ev.name,
      restoredStatus: prevStatus,
      restoredByRole: actorRole,
    },
    ip,
  });

  if (actorRole === "SUPER_ADMIN") {
    await db.insert(schema.tenantAnnouncements).values({
      tenantId: ev.tenantId,
      title: "Super Admin đã khôi phục sự kiện",
      content: `Sự kiện "${ev.name}" đã được khôi phục từ Thùng rác về trạng thái ${prevStatus}.`,
      isActive: true,
      createdBy: actorUserId,
    });
  }

  return { success: true, itemType: "EVENT" as const, id: ev.id, restoredStatus: prevStatus };
}

export async function hardDeleteTrashItem(params: {
  id: string;
  itemType: TrashItemType;
  actorUserId: string;
  reason: string;
  confirmName: string;
  ip?: string | null;
}) {
  const { id, itemType, actorUserId, reason, confirmName, ip } = params;
  const cleanReason = reason.trim();
  const cleanConfirm = confirmName.trim();
  if (cleanReason.length < 3) {
    throw createTrashError("Vui lòng nhập lý do xoá cứng (tối thiểu 3 ký tự).", 422, "REASON_REQUIRED");
  }

  if (itemType === "REGISTRATION") {
    const [reg] = await db
      .select()
      .from(schema.registrations)
      .where(and(eq(schema.registrations.id, id), isNotNull(schema.registrations.deletedAt)))
      .limit(1);

    if (!reg) {
      throw createTrashError("Không tìm thấy đăng ký trong Thùng rác.", 404, "TRASH_ITEM_NOT_FOUND");
    }

    const { canHardDelete, daysRemaining } = computeDays(reg.deletedAt!);
    if (!canHardDelete) {
      throw createTrashError(
        `Chưa đủ 30 ngày lưu trữ trong Thùng rác (còn ${daysRemaining} ngày). Không thể xoá cứng.`,
        422,
        "TRASH_RETENTION_NOT_ELAPSED"
      );
    }

    const validMatch =
      cleanConfirm === reg.fullName ||
      (reg.ticketCode && cleanConfirm.toUpperCase() === reg.ticketCode.toUpperCase());
    if (!validMatch) {
      throw createTrashError(
        "Tên hoặc mã vé xác nhận không khớp với hồ sơ cần xoá cứng.",
        422,
        "CONFIRMATION_MISMATCH"
      );
    }

    if (reg.avatarUrl) await deleteFileFromStorage("avatars", reg.avatarUrl).catch(() => {});
    if (reg.invitationImageUrl) await deleteFileFromStorage("invitations", reg.invitationImageUrl).catch(() => {});

    // Keep minimal consent proof per §21/§25.9: detach registrationId -> NULL before deleting registration
    await db
      .update(schema.registrationConsents)
      .set({ registrationId: null })
      .where(eq(schema.registrationConsents.registrationId, reg.id));

    await db.delete(schema.registrations).where(eq(schema.registrations.id, reg.id));

    await logAudit({
      tenantId: reg.tenantId,
      actorUserId,
      action: "registration.hard_delete",
      entityType: "registration",
      entityId: reg.id,
      detail: {
        ticketCode: reg.ticketCode,
        reason: cleanReason,
      },
      ip,
    });

    return { success: true, hardDeleted: true, itemType: "REGISTRATION" as const, id: reg.id };
  }

  // EVENT hard delete
  const [ev] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, id), eq(schema.events.status, "DELETED")))
    .limit(1);

  if (!ev) {
    throw createTrashError("Không tìm thấy sự kiện trong Thùng rác.", 404, "TRASH_ITEM_NOT_FOUND");
  }

  const fc = (ev.formConfig as Record<string, any>) || {};
  const deletedAt = typeof fc._deletedAt === "string" ? fc._deletedAt : ev.updatedAt;
  const { canHardDelete, daysRemaining } = computeDays(deletedAt);
  if (!canHardDelete) {
    throw createTrashError(
      `Chưa đủ 30 ngày lưu trữ trong Thùng rác (còn ${daysRemaining} ngày). Không thể xoá cứng.`,
      422,
      "TRASH_RETENTION_NOT_ELAPSED"
    );
  }

  if (cleanConfirm !== ev.name && cleanConfirm !== ev.slug) {
    throw createTrashError(
      "Tên hoặc slug sự kiện xác nhận không khớp.",
      422,
      "CONFIRMATION_MISMATCH"
    );
  }

  const regs = await db
    .select({
      id: schema.registrations.id,
      avatarUrl: schema.registrations.avatarUrl,
      invitationImageUrl: schema.registrations.invitationImageUrl,
    })
    .from(schema.registrations)
    .where(eq(schema.registrations.eventId, ev.id));

  for (const r of regs) {
    if (r.avatarUrl) await deleteFileFromStorage("avatars", r.avatarUrl).catch(() => {});
    if (r.invitationImageUrl) await deleteFileFromStorage("invitations", r.invitationImageUrl).catch(() => {});
  }

  await db.delete(schema.events).where(eq(schema.events.id, ev.id));

  await logAudit({
    tenantId: ev.tenantId,
    actorUserId,
    action: "event.hard_delete",
    entityType: "event",
    entityId: ev.id,
    detail: {
      name: ev.name,
      slug: ev.slug,
      reason: cleanReason,
    },
    ip,
  });

  return { success: true, hardDeleted: true, itemType: "EVENT" as const, id: ev.id };
}
