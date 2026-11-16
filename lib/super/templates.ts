import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";

function createTemplateError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export async function listSystemInvitationTemplates() {
  return await db
    .select()
    .from(schema.invitationTemplates)
    .where(eq(schema.invitationTemplates.isSystem, true))
    .orderBy(asc(schema.invitationTemplates.sortOrder), asc(schema.invitationTemplates.createdAt));
}

export async function createSystemInvitationTemplate(
  actorUserId: string,
  input: {
    key: string;
    name: string;
    layout?: Record<string, any>;
    isActive?: boolean;
    sortOrder?: number;
  },
  ip?: string | null
) {
  const cleanKey = (input.key || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-");
  const cleanName = input.name?.trim();

  if (!cleanKey || !/^[a-z0-9-_]{2,60}$/.test(cleanKey)) {
    throw createTemplateError(
      "Mã mẫu thiệp phải từ 2–60 ký tự chữ thường, số hoặc dấu gạch ngang.",
      422,
      "VALIDATION_ERROR"
    );
  }
  if (!cleanName || cleanName.length < 2 || cleanName.length > 100) {
    throw createTemplateError("Tên mẫu thiệp phải từ 2 đến 100 ký tự.", 422, "VALIDATION_ERROR");
  }

  const [existing] = await db
    .select({ id: schema.invitationTemplates.id })
    .from(schema.invitationTemplates)
    .where(eq(schema.invitationTemplates.key, cleanKey))
    .limit(1);

  if (existing) {
    throw createTemplateError("Mã mẫu thiệp này đã tồn tại.", 409, "TEMPLATE_KEY_TAKEN");
  }

  const defaultLayout = {
    theme: "navy-gold",
    headerBadge: "THƯ MỜI THAM DỰ",
    showQr: true,
    showTimeSlot: true,
    ...(input.layout || {}),
  };

  const [created] = await db
    .insert(schema.invitationTemplates)
    .values({
      key: cleanKey,
      name: cleanName,
      layout: defaultLayout,
      isSystem: true,
      tenantId: null,
      isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
      sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.floor(Number(input.sortOrder)) : 10,
    })
    .returning();

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "system.template.create",
    entityType: "invitation_template",
    entityId: created.id,
    detail: { key: created.key, name: created.name, isActive: created.isActive },
    ip,
  });

  return created;
}

export async function updateSystemInvitationTemplate(
  actorUserId: string,
  templateId: string,
  input: {
    name?: string;
    layout?: Record<string, any>;
    isActive?: boolean;
    sortOrder?: number;
  },
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.invitationTemplates)
    .where(eq(schema.invitationTemplates.id, templateId))
    .limit(1);

  if (!existing || !existing.isSystem) {
    throw createTemplateError("Mẫu thiệp hệ thống không tồn tại.", 404, "TEMPLATE_NOT_FOUND");
  }

  const updates: Record<string, any> = {
    updatedAt: new Date().toISOString(),
  };
  if (input.name !== undefined) {
    const clean = input.name.trim();
    if (clean.length < 2 || clean.length > 100) {
      throw createTemplateError("Tên mẫu thiệp phải từ 2 đến 100 ký tự.", 422, "VALIDATION_ERROR");
    }
    updates.name = clean;
  }
  if (input.layout !== undefined && typeof input.layout === "object") {
    updates.layout = { ...((existing.layout as any) || {}), ...input.layout };
  }
  if (input.isActive !== undefined) {
    updates.isActive = Boolean(input.isActive);
  }
  if (input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))) {
    updates.sortOrder = Math.floor(Number(input.sortOrder));
  }

  const [updated] = await db
    .update(schema.invitationTemplates)
    .set(updates)
    .where(eq(schema.invitationTemplates.id, existing.id))
    .returning();

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "system.template.update",
    entityType: "invitation_template",
    entityId: updated.id,
    detail: { key: updated.key, name: updated.name, isActive: updated.isActive },
    ip,
  });

  return updated;
}
