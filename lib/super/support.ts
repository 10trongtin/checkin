import { and, desc, eq, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";

function createSupportError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export async function listSuperAnnouncements() {
  return await db
    .select({
      id: schema.tenantAnnouncements.id,
      targetScope: schema.tenantAnnouncements.targetScope,
      targetPlanKey: schema.tenantAnnouncements.targetPlanKey,
      targetTenantId: schema.tenantAnnouncements.targetTenantId,
      targetTenantName: schema.tenants.name,
      title: schema.tenantAnnouncements.title,
      content: schema.tenantAnnouncements.content,
      severity: schema.tenantAnnouncements.severity,
      isActive: schema.tenantAnnouncements.isActive,
      startsAt: schema.tenantAnnouncements.startsAt,
      expiresAt: schema.tenantAnnouncements.expiresAt,
      createdBy: schema.tenantAnnouncements.createdBy,
      createdAt: schema.tenantAnnouncements.createdAt,
    })
    .from(schema.tenantAnnouncements)
    .leftJoin(schema.tenants, eq(schema.tenantAnnouncements.targetTenantId, schema.tenants.id))
    .orderBy(desc(schema.tenantAnnouncements.createdAt))
    .limit(50);
}

export async function createSuperAnnouncement(
  actorUserId: string,
  input: {
    targetScope?: "ALL" | "PLAN" | "TENANT";
    targetPlanKey?: string | null;
    targetTenantId?: string | null;
    title: string;
    content: string;
    severity?: "INFO" | "WARNING" | "URGENT";
    expiresAt?: string | null;
  },
  ip?: string | null
) {
  const title = input.title?.trim();
  const content = input.content?.trim();
  const targetScope = input.targetScope || "ALL";
  const severity = input.severity || "INFO";

  if (!title || title.length < 3 || !content || content.length < 5) {
    throw createSupportError("Vui lòng nhập tiêu đề (>=3 ký tự) và nội dung thông báo (>=5 ký tự).", 422, "VALIDATION_ERROR");
  }
  if (!["ALL", "PLAN", "TENANT"].includes(targetScope)) {
    throw createSupportError("Phạm vi thông báo không hợp lệ.", 422, "VALIDATION_ERROR");
  }
  if (targetScope === "PLAN" && !input.targetPlanKey?.trim()) {
    throw createSupportError("Vui lòng chọn mã gói nhận thông báo.", 422, "VALIDATION_ERROR");
  }
  if (targetScope === "TENANT" && !input.targetTenantId?.trim()) {
    throw createSupportError("Vui lòng chọn tổ chức nhận thông báo.", 422, "VALIDATION_ERROR");
  }

  const [created] = await db
    .insert(schema.tenantAnnouncements)
    .values({
      targetScope,
      targetPlanKey: targetScope === "PLAN" ? input.targetPlanKey!.trim().toUpperCase() : null,
      targetTenantId: targetScope === "TENANT" ? input.targetTenantId!.trim() : null,
      title,
      content,
      severity: ["INFO", "WARNING", "URGENT"].includes(severity) ? severity : "INFO",
      isActive: true,
      expiresAt: input.expiresAt || null,
      createdBy: actorUserId,
    })
    .returning();

  await logAudit({
    tenantId: created.targetTenantId,
    actorUserId,
    action: "super.announcement.create",
    entityType: "tenant_announcement",
    entityId: created.id,
    detail: {
      targetScope: created.targetScope,
      targetPlanKey: created.targetPlanKey,
      severity: created.severity,
      title: created.title,
    },
    ip,
  });

  return created;
}

export async function toggleSuperAnnouncement(
  actorUserId: string,
  announcementId: string,
  isActive: boolean,
  ip?: string | null
) {
  const [updated] = await db
    .update(schema.tenantAnnouncements)
    .set({ isActive: Boolean(isActive) })
    .where(eq(schema.tenantAnnouncements.id, announcementId))
    .returning();

  if (!updated) {
    throw createSupportError("Thông báo không tồn tại.", 404, "NOT_FOUND");
  }

  await logAudit({
    tenantId: updated.targetTenantId,
    actorUserId,
    action: "super.announcement.toggle",
    entityType: "tenant_announcement",
    entityId: updated.id,
    detail: { isActive: updated.isActive },
    ip,
  });

  return updated;
}

/**
 * Fetches active announcements matching a tenant for Admin Portal banner display (§10.8 Group 8).
 */
export async function getActiveAnnouncementsForTenant(tenantId: string) {
  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      plan: schema.tenants.plan,
      planKey: schema.tenants.planKey,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) return [];

  const effectivePlan = (tenant.planKey || tenant.plan || "INTERNAL").toUpperCase();
  const nowIso = new Date().toISOString();

  return await db
    .select({
      id: schema.tenantAnnouncements.id,
      title: schema.tenantAnnouncements.title,
      content: schema.tenantAnnouncements.content,
      severity: schema.tenantAnnouncements.severity,
      targetScope: schema.tenantAnnouncements.targetScope,
      startsAt: schema.tenantAnnouncements.startsAt,
      expiresAt: schema.tenantAnnouncements.expiresAt,
      createdAt: schema.tenantAnnouncements.createdAt,
    })
    .from(schema.tenantAnnouncements)
    .where(
      and(
        eq(schema.tenantAnnouncements.isActive, true),
        sql`${schema.tenantAnnouncements.startsAt} <= ${nowIso}::timestamptz`,
        sql`(${schema.tenantAnnouncements.expiresAt} IS NULL OR ${schema.tenantAnnouncements.expiresAt} > ${nowIso}::timestamptz)`,
        or(
          eq(schema.tenantAnnouncements.targetScope, "ALL"),
          and(
            eq(schema.tenantAnnouncements.targetScope, "PLAN"),
            eq(schema.tenantAnnouncements.targetPlanKey, effectivePlan)
          ),
          and(
            eq(schema.tenantAnnouncements.targetScope, "TENANT"),
            eq(schema.tenantAnnouncements.targetTenantId, tenantId)
          )
        )
      )
    )
    .orderBy(desc(schema.tenantAnnouncements.createdAt))
    .limit(5);
}

export async function listSupportRequests(statusFilter?: string) {
  return await db
    .select({
      id: schema.supportRequests.id,
      tenantId: schema.supportRequests.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      subject: schema.supportRequests.subject,
      description: schema.supportRequests.description,
      channel: schema.supportRequests.channel,
      priority: schema.supportRequests.priority,
      status: schema.supportRequests.status,
      internalNotes: schema.supportRequests.internalNotes,
      resolvedAt: schema.supportRequests.resolvedAt,
      createdAt: schema.supportRequests.createdAt,
      updatedAt: schema.supportRequests.updatedAt,
    })
    .from(schema.supportRequests)
    .leftJoin(schema.tenants, eq(schema.supportRequests.tenantId, schema.tenants.id))
    .where(statusFilter ? eq(schema.supportRequests.status, statusFilter) : undefined)
    .orderBy(desc(schema.supportRequests.createdAt))
    .limit(100);
}

export async function createSupportRequest(
  actorUserId: string,
  input: {
    tenantId: string;
    subject: string;
    description: string;
    channel?: string;
    priority?: string;
    internalNotes?: string;
  },
  ip?: string | null
) {
  const subject = input.subject?.trim();
  const description = input.description?.trim();
  if (!input.tenantId || !subject || !description) {
    throw createSupportError("Vui lòng chọn tổ chức, nhập tiêu đề và mô tả yêu cầu hỗ trợ.", 422, "VALIDATION_ERROR");
  }

  const [tenant] = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, input.tenantId))
    .limit(1);
  if (!tenant) {
    throw createSupportError("Tổ chức không tồn tại.", 404, "TENANT_NOT_FOUND");
  }

  const [created] = await db
    .insert(schema.supportRequests)
    .values({
      tenantId: input.tenantId,
      subject,
      description,
      channel: (input.channel || "EMAIL").trim().toUpperCase(),
      priority: ["LOW", "NORMAL", "HIGH", "URGENT"].includes((input.priority || "").toUpperCase())
        ? input.priority!.toUpperCase()
        : "NORMAL",
      status: "OPEN",
      internalNotes: input.internalNotes?.trim() || null,
      createdBy: actorUserId,
      updatedBy: actorUserId,
    })
    .returning();

  await logAudit({
    tenantId: created.tenantId,
    actorUserId,
    action: "super.support_request.create",
    entityType: "support_request",
    entityId: created.id,
    detail: { subject: created.subject, priority: created.priority, channel: created.channel },
    ip,
  });

  return created;
}

export async function updateSupportRequest(
  actorUserId: string,
  requestId: string,
  input: {
    status?: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
    priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
    internalNotes?: string | null;
  },
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.supportRequests)
    .where(eq(schema.supportRequests.id, requestId))
    .limit(1);

  if (!existing) {
    throw createSupportError("Yêu cầu hỗ trợ không tồn tại.", 404, "NOT_FOUND");
  }

  const nowIso = new Date().toISOString();
  const updates: Record<string, any> = {
    updatedBy: actorUserId,
    updatedAt: nowIso,
  };

  if (input.status && ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(input.status)) {
    updates.status = input.status;
    if ((input.status === "RESOLVED" || input.status === "CLOSED") && !existing.resolvedAt) {
      updates.resolvedAt = nowIso;
    }
  }
  if (input.priority && ["LOW", "NORMAL", "HIGH", "URGENT"].includes(input.priority)) {
    updates.priority = input.priority;
  }
  if (input.internalNotes !== undefined) {
    updates.internalNotes = input.internalNotes?.trim() || null;
  }

  const [updated] = await db
    .update(schema.supportRequests)
    .set(updates)
    .where(eq(schema.supportRequests.id, requestId))
    .returning();

  await logAudit({
    tenantId: updated.tenantId,
    actorUserId,
    action: "super.support_request.update",
    entityType: "support_request",
    entityId: updated.id,
    detail: { status: updated.status, priority: updated.priority },
    ip,
  });

  return updated;
}
