import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dataSubjectRequests, platformSettings, registrations, tenants } from "@/db/schema";
import { hardDeleteRegistration } from "@/lib/admin/registrations";
import { logAudit } from "@/lib/audit/log";

const DEFAULT_DSR_DUE_DAYS = 30;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export async function getDsrDueDays(): Promise<number> {
  try {
    const [row] = await db
      .select({ operationalDefaults: platformSettings.operationalDefaults })
      .from(platformSettings)
      .where(eq(platformSettings.key, "default"))
      .limit(1);
    const configured = Number((row?.operationalDefaults as any)?.dsrDueDays);
    if (Number.isFinite(configured) && configured >= 1 && configured <= 365) {
      return Math.floor(configured);
    }
  } catch {
    // fallback
  }
  return DEFAULT_DSR_DUE_DAYS;
}

export async function createDataSubjectRequest(params: {
  tenantId: string;
  registrationId?: string | null;
  requesterName: string;
  requesterContact: string;
  type: "DELETE" | "CORRECT" | "EXPORT";
  detail?: string;
  actorUserId: string;
  ip?: string | null;
}) {
  const dueDays = await getDsrDueDays();
  const dueAt = new Date(Date.now() + dueDays * ONE_DAY_MS).toISOString();

  if (params.registrationId) {
    const [reg] = await db
      .select({ id: registrations.id, tenantId: registrations.tenantId })
      .from(registrations)
      .where(
        and(
          eq(registrations.id, params.registrationId),
          eq(registrations.tenantId, params.tenantId)
        )
      )
      .limit(1);
    if (!reg) {
      throw Object.assign(new Error("Đăng ký không thuộc tổ chức này"), {
        statusCode: 404,
        code: "REGISTRATION_NOT_FOUND",
      });
    }
  }

  const [created] = await db
    .insert(dataSubjectRequests)
    .values({
      tenantId: params.tenantId,
      registrationId: params.registrationId ?? null,
      requesterName: params.requesterName.trim(),
      requesterContact: params.requesterContact.trim(),
      type: params.type,
      detail: params.detail?.trim() || "",
      status: "PENDING",
      dueAt,
    })
    .returning();

  await logAudit({
    tenantId: params.tenantId,
    actorUserId: params.actorUserId,
    action: "DSR_CREATED",
    entityType: "data_subject_requests",
    entityId: created.id,
    detail: {
      type: created.type,
      dueAt: created.dueAt,
      registrationId: created.registrationId,
    },
    ip: params.ip ?? null,
  });

  return created;
}

export async function listDataSubjectRequests(filters: {
  tenantId?: string;
  status?: string;
} = {}) {
  const conds: any[] = [];
  if (filters.tenantId) conds.push(eq(dataSubjectRequests.tenantId, filters.tenantId));
  if (filters.status && filters.status !== "ALL") {
    conds.push(eq(dataSubjectRequests.status, filters.status as any));
  }

  const rows = await db
    .select({
      id: dataSubjectRequests.id,
      tenantId: dataSubjectRequests.tenantId,
      tenantName: tenants.name,
      registrationId: dataSubjectRequests.registrationId,
      registrationName: registrations.fullName,
      requesterName: dataSubjectRequests.requesterName,
      requesterContact: dataSubjectRequests.requesterContact,
      type: dataSubjectRequests.type,
      detail: dataSubjectRequests.detail,
      status: dataSubjectRequests.status,
      dueAt: dataSubjectRequests.dueAt,
      handledBy: dataSubjectRequests.handledBy,
      handledAt: dataSubjectRequests.handledAt,
      note: dataSubjectRequests.note,
      createdAt: dataSubjectRequests.createdAt,
    })
    .from(dataSubjectRequests)
    .leftJoin(tenants, eq(dataSubjectRequests.tenantId, tenants.id))
    .leftJoin(registrations, eq(dataSubjectRequests.registrationId, registrations.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(dataSubjectRequests.createdAt))
    .limit(200);

  const nowIso = new Date().toISOString();
  return rows.map((r) => ({
    ...r,
    isOverdue:
      (r.status === "PENDING" || r.status === "IN_PROGRESS") && r.dueAt < nowIso,
  }));
}

export async function updateDataSubjectRequest(params: {
  id: string;
  status: "PENDING" | "IN_PROGRESS" | "DONE" | "REJECTED";
  note?: string;
  actorUserId: string;
  ip?: string | null;
}) {
  const [existing] = await db
    .select()
    .from(dataSubjectRequests)
    .where(eq(dataSubjectRequests.id, params.id))
    .limit(1);

  if (!existing) {
    throw Object.assign(new Error("Không tìm thấy yêu cầu dữ liệu cá nhân"), {
      statusCode: 404,
      code: "DSR_NOT_FOUND",
    });
  }

  let executionSummary: Record<string, any> | null = null;
  if (params.status === "DONE" && existing.type === "DELETE" && existing.registrationId) {
    try {
      await hardDeleteRegistration(
        existing.tenantId,
        params.actorUserId,
        existing.registrationId
      );
      executionSummary = { deletedRegistrationId: existing.registrationId };
    } catch (err: any) {
      if (err?.code !== "REGISTRATION_NOT_FOUND") {
        throw err;
      }
      executionSummary = { alreadyDeleted: true };
    }
  } else if (params.status === "DONE" && existing.type === "EXPORT" && existing.registrationId) {
    const [reg] = await db
      .select()
      .from(registrations)
      .where(
        and(
          eq(registrations.id, existing.registrationId),
          eq(registrations.tenantId, existing.tenantId)
        )
      )
      .limit(1);
    executionSummary = { exportedRecordFound: Boolean(reg) };
  }

  const isTerminal = params.status === "DONE" || params.status === "REJECTED";
  const [updated] = await db
    .update(dataSubjectRequests)
    .set({
      status: params.status,
      note: params.note !== undefined ? params.note.trim() : existing.note,
      handledBy: isTerminal ? params.actorUserId : existing.handledBy,
      handledAt: isTerminal ? new Date().toISOString() : existing.handledAt,
    })
    .where(eq(dataSubjectRequests.id, existing.id))
    .returning();

  await logAudit({
    tenantId: existing.tenantId,
    actorUserId: params.actorUserId,
    action: "DSR_UPDATED",
    entityType: "data_subject_requests",
    entityId: existing.id,
    detail: {
      previousStatus: existing.status,
      nextStatus: params.status,
      executionSummary,
    },
    ip: params.ip ?? null,
  });

  return { request: updated, executionSummary };
}
