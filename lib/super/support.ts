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
      planTarget: schema.tenantAnnouncements.planTarget,
      targetTenantId: schema.tenantAnnouncements.targetTenantId,
      tenantId: schema.tenantAnnouncements.tenantId,
      targetTenantName: schema.tenants.name,
      title: schema.tenantAnnouncements.title,
      content: schema.tenantAnnouncements.content,
      body: schema.tenantAnnouncements.body,
      severity: schema.tenantAnnouncements.severity,
      isActive: schema.tenantAnnouncements.isActive,
      startsAt: schema.tenantAnnouncements.startsAt,
      expiresAt: schema.tenantAnnouncements.expiresAt,
      createdBy: schema.tenantAnnouncements.createdBy,
      createdAt: schema.tenantAnnouncements.createdAt,
    })
    .from(schema.tenantAnnouncements)
    .leftJoin(
      schema.tenants,
      sql`${schema.tenants.id} = COALESCE(${schema.tenantAnnouncements.tenantId}, ${schema.tenantAnnouncements.targetTenantId})`
    )
    .orderBy(desc(schema.tenantAnnouncements.createdAt))
    .limit(50);
}

export async function createSuperAnnouncement(
  actorUserId: string,
  input: {
    targetScope?: "ALL" | "PLAN" | "TENANT";
    targetPlanKey?: string | null;
    planTarget?: string | null;
    targetTenantId?: string | null;
    tenantId?: string | null;
    title: string;
    content?: string;
    body?: string;
    severity?: "INFO" | "WARNING" | "URGENT";
    expiresAt?: string | null;
  },
  ip?: string | null
) {
  const title = input.title?.trim();
  const content = (input.body ?? input.content)?.trim();
  const explicitTenantId = (input.tenantId ?? input.targetTenantId)?.trim() || null;
  const explicitPlanTarget = (input.planTarget ?? input.targetPlanKey)?.trim().toUpperCase() || null;

  if (explicitTenantId && explicitPlanTarget) {
    throw createSupportError(
      "Chỉ được chọn tối đa 1 trong 2: tổ chức (tenantId) hoặc gói (planTarget).",
      422,
      "VALIDATION_ERROR"
    );
  }

  let targetScope = input.targetScope || (explicitTenantId ? "TENANT" : explicitPlanTarget ? "PLAN" : "ALL");
  if (explicitTenantId) targetScope = "TENANT";
  else if (explicitPlanTarget) targetScope = "PLAN";

  const severity = input.severity || "INFO";

  if (!title || title.length < 3 || !content || content.length < 5) {
    throw createSupportError("Vui lòng nhập tiêu đề (>=3 ký tự) và nội dung thông báo (>=5 ký tự).", 422, "VALIDATION_ERROR");
  }
  if (!["ALL", "PLAN", "TENANT"].includes(targetScope)) {
    throw createSupportError("Phạm vi thông báo không hợp lệ.", 422, "VALIDATION_ERROR");
  }
  if (targetScope === "PLAN" && !explicitPlanTarget) {
    throw createSupportError("Vui lòng chọn mã gói nhận thông báo.", 422, "VALIDATION_ERROR");
  }
  if (targetScope === "TENANT" && !explicitTenantId) {
    throw createSupportError("Vui lòng chọn tổ chức nhận thông báo.", 422, "VALIDATION_ERROR");
  }

  const finalPlan = targetScope === "PLAN" ? explicitPlanTarget : null;
  const finalTenantId = targetScope === "TENANT" ? explicitTenantId : null;

  const [created] = await db
    .insert(schema.tenantAnnouncements)
    .values({
      targetScope,
      targetPlanKey: finalPlan,
      planTarget: finalPlan,
      targetTenantId: finalTenantId,
      tenantId: finalTenantId,
      title,
      content,
      body: content,
      severity: ["INFO", "WARNING", "URGENT"].includes(severity) ? severity : "INFO",
      isActive: true,
      expiresAt: input.expiresAt || null,
      createdBy: actorUserId,
    })
    .returning();

  await logAudit({
    tenantId: finalTenantId,
    actorUserId,
    action: "announcement.send",
    entityType: "tenant_announcement",
    entityId: created.id,
    detail: {
      targetScope: created.targetScope,
      planTarget: finalPlan,
      tenantId: finalTenantId,
      severity: created.severity,
      title: created.title,
    },
    ip,
  });

  return created;
}

export async function updateSuperAnnouncement(
  actorUserId: string,
  announcementId: string,
  input: {
    title?: string;
    body?: string;
    content?: string;
    isActive?: boolean;
    expiresAt?: string | null;
  },
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.tenantAnnouncements)
    .where(eq(schema.tenantAnnouncements.id, announcementId))
    .limit(1);

  if (!existing) {
    throw createSupportError("Thông báo không tồn tại.", 404, "NOT_FOUND");
  }

  const updates: Record<string, any> = {};
  if (input.title !== undefined) {
    const clean = input.title.trim();
    if (clean.length < 3) throw createSupportError("Tiêu đề phải tối thiểu 3 ký tự.", 422, "VALIDATION_ERROR");
    updates.title = clean;
  }
  const nextBody = input.body ?? input.content;
  if (nextBody !== undefined) {
    const clean = nextBody.trim();
    if (clean.length < 5) throw createSupportError("Nội dung thông báo phải tối thiểu 5 ký tự.", 422, "VALIDATION_ERROR");
    updates.content = clean;
    updates.body = clean;
  }
  if (input.isActive !== undefined) updates.isActive = Boolean(input.isActive);
  if (input.expiresAt !== undefined) updates.expiresAt = input.expiresAt || null;

  const [updated] = await db
    .update(schema.tenantAnnouncements)
    .set(updates)
    .where(eq(schema.tenantAnnouncements.id, announcementId))
    .returning();

  await logAudit({
    tenantId: updated.tenantId ?? updated.targetTenantId,
    actorUserId,
    action: "super.announcement.update",
    entityType: "tenant_announcement",
    entityId: updated.id,
    detail: { isActive: updated.isActive, title: updated.title },
    ip,
  });

  return updated;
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
      body: schema.tenantAnnouncements.body,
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
          and(
            eq(schema.tenantAnnouncements.targetScope, "ALL"),
            sql`COALESCE(${schema.tenantAnnouncements.tenantId}, ${schema.tenantAnnouncements.targetTenantId}) IS NULL`,
            sql`COALESCE(${schema.tenantAnnouncements.planTarget}, ${schema.tenantAnnouncements.targetPlanKey}) IS NULL`
          ),
          sql`UPPER(COALESCE(${schema.tenantAnnouncements.planTarget}, ${schema.tenantAnnouncements.targetPlanKey})) = ${effectivePlan}`,
          sql`COALESCE(${schema.tenantAnnouncements.tenantId}, ${schema.tenantAnnouncements.targetTenantId}) = ${tenantId}::uuid`
        )
      )
    )
    .orderBy(desc(schema.tenantAnnouncements.createdAt))
    .limit(5);
}

export async function listSupportRequests(statusFilter?: string) {
  const rows = await db
    .select({
      id: schema.supportTickets.id,
      tenantId: schema.supportTickets.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      title: schema.supportTickets.title,
      content: schema.supportTickets.content,
      status: schema.supportTickets.status,
      createdBy: schema.supportTickets.createdBy,
      resolvedBy: schema.supportTickets.resolvedBy,
      resolvedAt: schema.supportTickets.resolvedAt,
      createdAt: schema.supportTickets.createdAt,
      updatedAt: schema.supportTickets.updatedAt,
    })
    .from(schema.supportTickets)
    .leftJoin(schema.tenants, eq(schema.supportTickets.tenantId, schema.tenants.id))
    .where(
      statusFilter && ["OPEN", "IN_PROGRESS", "RESOLVED"].includes(statusFilter.toUpperCase())
        ? eq(schema.supportTickets.status, statusFilter.toUpperCase() as any)
        : undefined
    )
    .orderBy(desc(schema.supportTickets.createdAt))
    .limit(100);

  return rows.map((r) => ({
    ...r,
    subject: r.title,
    description: r.content,
    channel: "EMAIL",
    priority: "NORMAL",
  }));
}

export async function createSupportRequest(
  actorUserId: string,
  input: {
    tenantId: string;
    title?: string;
    content?: string;
    subject?: string;
    description?: string;
    channel?: string;
    priority?: string;
    internalNotes?: string;
  },
  ip?: string | null
) {
  const title = (input.title ?? input.subject)?.trim();
  const content = (input.content ?? input.description)?.trim();
  if (!input.tenantId || !title || !content) {
    throw createSupportError("Vui lòng chọn tổ chức, nhập tiêu đề và nội dung yêu cầu hỗ trợ.", 422, "VALIDATION_ERROR");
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
    .insert(schema.supportTickets)
    .values({
      tenantId: input.tenantId,
      title,
      content,
      status: "OPEN",
      createdBy: actorUserId,
    })
    .returning();

  await logAudit({
    tenantId: created.tenantId,
    actorUserId,
    action: "super.support_ticket.create",
    entityType: "support_ticket",
    entityId: created.id,
    detail: { title: created.title },
    ip,
  });

  return {
    ...created,
    subject: created.title,
    description: created.content,
  };
}

export async function updateSupportRequest(
  actorUserId: string,
  requestId: string,
  input: {
    status?: "OPEN" | "IN_PROGRESS" | "RESOLVED";
    priority?: string;
    internalNotes?: string | null;
  },
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.supportTickets)
    .where(eq(schema.supportTickets.id, requestId))
    .limit(1);

  if (!existing) {
    throw createSupportError("Yêu cầu hỗ trợ không tồn tại.", 404, "NOT_FOUND");
  }

  const nowIso = new Date().toISOString();
  const updates: Record<string, any> = {
    updatedAt: nowIso,
  };

  if (input.status !== undefined) {
    if (!["OPEN", "IN_PROGRESS", "RESOLVED"].includes(input.status)) {
      throw createSupportError(
        "Trạng thái hỗ trợ chỉ chấp nhận: OPEN, IN_PROGRESS, RESOLVED.",
        422,
        "VALIDATION_ERROR"
      );
    }
    updates.status = input.status;
    if (input.status === "RESOLVED") {
      updates.resolvedAt = existing.resolvedAt || nowIso;
      updates.resolvedBy = actorUserId;
    } else {
      updates.resolvedAt = null;
      updates.resolvedBy = null;
    }
  }

  const [updated] = await db
    .update(schema.supportTickets)
    .set(updates)
    .where(eq(schema.supportTickets.id, requestId))
    .returning();

  await logAudit({
    tenantId: updated.tenantId,
    actorUserId,
    action: "super.support_ticket.update",
    entityType: "support_ticket",
    entityId: updated.id,
    detail: { status: updated.status },
    ip,
  });

  return {
    ...updated,
    subject: updated.title,
    description: updated.content,
  };
}
