import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";
import { recordTrialAbuseForDeletedTenant } from "@/lib/billing/trial-abuse";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { revokeAllTenantSessions } from "@/lib/auth/sessions";

export async function recordLoginHistory(params: {
  userId?: string | null;
  tenantId?: string | null;
  email?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  success: boolean;
}) {
  try {
    let userId = params.userId ?? null;
    let tenantId = params.tenantId ?? null;
    if (!userId && params.email) {
      const [u] = await db
        .select({ id: schema.users.id, tenantId: schema.users.tenantId, role: schema.users.role })
        .from(schema.users)
        .where(eq(schema.users.email, params.email.trim().toLowerCase()))
        .limit(1);
      if (u) {
        userId = u.id;
        tenantId = u.role === "SUPER_ADMIN" ? null : u.tenantId || null;
      }
    }
    await db.insert(schema.loginHistory).values({
      userId,
      tenantId,
      ip: params.ip || null,
      userAgent: params.userAgent ? params.userAgent.slice(0, 500) : null,
      success: Boolean(params.success),
    });
  } catch {
    // Non-blocking audit telemetry
  }
}

export async function pruneOldLoginHistory(days = 90): Promise<number> {
  const cutoffIso = new Date(Date.now() - Math.max(1, days) * 24 * 60 * 60 * 1000).toISOString();
  const deleted = await db
    .delete(schema.loginHistory)
    .where(lt(schema.loginHistory.createdAt, cutoffIso))
    .returning({ id: schema.loginHistory.id });
  return deleted.length;
}

export async function listLoginHistory(filters?: {
  userId?: string;
  tenantId?: string;
  success?: boolean | null;
  page?: number;
  pageSize?: number;
}) {
  const pageSize = Math.min(100, Math.max(1, filters?.pageSize || 20));
  const conds: any[] = [];
  if (filters?.userId) conds.push(eq(schema.loginHistory.userId, filters.userId));
  if (filters?.tenantId) conds.push(eq(schema.loginHistory.tenantId, filters.tenantId));
  if (filters?.success !== undefined && filters?.success !== null) {
    conds.push(eq(schema.loginHistory.success, filters.success));
  }

  const allRows = await db
    .select({
      id: schema.loginHistory.id,
      userId: schema.loginHistory.userId,
      tenantId: schema.loginHistory.tenantId,
      ip: schema.loginHistory.ip,
      userAgent: schema.loginHistory.userAgent,
      success: schema.loginHistory.success,
      createdAt: schema.loginHistory.createdAt,
      userName: schema.users.name,
      userEmail: schema.users.email,
      userRole: schema.users.role,
      tenantName: schema.tenants.name,
    })
    .from(schema.loginHistory)
    .leftJoin(schema.users, eq(schema.loginHistory.userId, schema.users.id))
    .leftJoin(schema.tenants, eq(schema.loginHistory.tenantId, schema.tenants.id))
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(schema.loginHistory.createdAt))
    .limit(500);

  const total = allRows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, filters?.page || 1));
  const slice = allRows.slice((page - 1) * pageSize, page * pageSize);

  // Compute abnormal flags (§9.3 #43): >=5 fails in 15m OR unseen IP for that account
  const userIds = Array.from(new Set(slice.map((r) => r.userId).filter(Boolean) as string[]));
  const historicalRows =
    userIds.length > 0
      ? await db
          .select({
            id: schema.loginHistory.id,
            userId: schema.loginHistory.userId,
            ip: schema.loginHistory.ip,
            success: schema.loginHistory.success,
            createdAt: schema.loginHistory.createdAt,
          })
          .from(schema.loginHistory)
          .where(inArray(schema.loginHistory.userId, userIds))
          .orderBy(desc(schema.loginHistory.createdAt))
          .limit(2000)
      : [];

  const historyByUser = new Map<string, typeof historicalRows>();
  for (const h of historicalRows) {
    if (!h.userId) continue;
    const arr = historyByUser.get(h.userId) || [];
    arr.push(h);
    historyByUser.set(h.userId, arr);
  }

  const FIFTEEN_MIN_MS = 15 * 60 * 1000;
  const enriched = slice.map((row) => {
    let tooManyFails = false;
    let newUnseenIp = false;
    if (row.userId) {
      const userHist = historyByUser.get(row.userId) || [];
      const rowTime = new Date(row.createdAt).getTime();
      const recentFails = userHist.filter(
        (h) => !h.success && Math.abs(rowTime - new Date(h.createdAt).getTime()) <= FIFTEEN_MIN_MS
      );
      tooManyFails = recentFails.length >= 5;

      if (row.ip) {
        const priorIps = new Set(
          userHist
            .filter((h) => h.success && h.id !== row.id && new Date(h.createdAt).getTime() < rowTime && h.ip)
            .map((h) => h.ip!)
        );
        if (priorIps.size > 0 && !priorIps.has(row.ip)) {
          newUnseenIp = true;
        }
      }
    }
    return {
      ...row,
      abnormal: tooManyFails || newUnseenIp,
      abnormalReasons: [
        ...(tooManyFails ? ["TOO_MANY_FAILS_15M"] : []),
        ...(newUnseenIp ? ["NEW_UNSEEN_IP"] : []),
      ],
    };
  });

  return {
    items: enriched,
    total,
    page,
    pageSize,
    totalPages,
  };
}

export async function getSuperComplianceOverview() {
  const nowIso = new Date().toISOString();
  const last24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // 1. Recent login history (success + failed + lockout) from audit_logs + active/recent user_sessions
  const loginEvents = await db
    .select({
      id: schema.auditLogs.id,
      tenantId: schema.auditLogs.tenantId,
      tenantName: schema.tenants.name,
      actorUserId: schema.auditLogs.actorUserId,
      userName: schema.users.name,
      userEmail: schema.users.email,
      action: schema.auditLogs.action,
      detail: schema.auditLogs.detail,
      ip: schema.auditLogs.ip,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .leftJoin(schema.tenants, eq(schema.auditLogs.tenantId, schema.tenants.id))
    .where(
      inArray(schema.auditLogs.action, [
        "auth.login.success",
        "auth.login.failed",
        "auth.login.locked",
        "auth.password.reset",
        "auth.password.change",
      ])
    )
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(60);

  // 2. Currently brute-force locked accounts
  const tempLockedUsers = await db
    .select({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      tenantName: schema.tenants.name,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      failedLoginCount: schema.users.failedLoginCount,
      lockedUntilAt: schema.users.lockedUntilAt,
    })
    .from(schema.users)
    .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
    .where(sql`${schema.users.lockedUntilAt} IS NOT NULL AND ${schema.users.lockedUntilAt} > ${nowIso}::timestamptz`)
    .orderBy(desc(schema.users.lockedUntilAt));

  // 3. Multi-IP alerts in last 24h per user
  const activeSessions24h = await db
    .select({
      userId: schema.userSessions.userId,
      userName: schema.users.name,
      userEmail: schema.users.email,
      ip: schema.userSessions.ip,
      userAgent: schema.userSessions.userAgent,
      createdAt: schema.userSessions.createdAt,
    })
    .from(schema.userSessions)
    .leftJoin(schema.users, eq(schema.userSessions.userId, schema.users.id))
    .where(gte(schema.userSessions.createdAt, last24hIso))
    .orderBy(desc(schema.userSessions.createdAt))
    .limit(100);

  const ipByUser = new Map<string, { email: string; name: string; ips: Set<string> }>();
  for (const s of activeSessions24h) {
    if (!s.ip || !s.userEmail) continue;
    const entry = ipByUser.get(s.userId) || {
      email: s.userEmail,
      name: s.userName || "",
      ips: new Set<string>(),
    };
    entry.ips.add(s.ip);
    ipByUser.set(s.userId, entry);
  }
  const multiIpAlerts = Array.from(ipByUser.entries())
    .filter(([, v]) => v.ips.size >= 3)
    .map(([userId, v]) => ({
      userId,
      userName: v.name,
      userEmail: v.email,
      distinctIpCount: v.ips.size,
      ips: Array.from(v.ips),
    }));

  // 4. Read-only Backup & PITR status (§10.8 Group 7 — restore via Supabase Dashboard only)
  const backupStatus = {
    provider: "Supabase Managed Postgres (Singapore ap-southeast-1)",
    pitrAvailableOnPaidPlan: true,
    restorePolicy:
      "Chỉ đọc tại Super Admin Console. Mọi thao tác Restore / Point-in-Time Recovery (PITR) bắt buộc thực hiện trực tiếp tại Supabase Dashboard.",
    rpoTarget: "Hằng ngày (Automated Daily Backup) / PITR theo gói Supabase",
    auditLogImmutable: true,
    legalBasis: "Luật Bảo vệ dữ liệu cá nhân (PDPL 91/2025/QH15 & Nghị định 13/2023/NĐ-CP)",
  };

  return {
    loginEvents,
    tempLockedUsers,
    multiIpAlerts,
    backupStatus,
  };
}

export async function exportAuditLogsExcelBuffer(filters?: {
  tenantId?: string;
  action?: string;
  breakGlassOnly?: boolean;
}): Promise<Buffer> {
  const conds: any[] = [];
  if (filters?.tenantId) conds.push(eq(schema.auditLogs.tenantId, filters.tenantId));
  if (filters?.action) conds.push(eq(schema.auditLogs.action, filters.action));
  if (filters?.breakGlassOnly) {
    conds.push(sql`COALESCE((${schema.auditLogs.detail}->>'break_glass')::boolean, false) = true`);
  }

  const rows = await db
    .select({
      createdAt: schema.auditLogs.createdAt,
      action: schema.auditLogs.action,
      entityType: schema.auditLogs.entityType,
      entityId: schema.auditLogs.entityId,
      tenantName: schema.tenants.name,
      actorName: schema.users.name,
      actorEmail: schema.users.email,
      ip: schema.auditLogs.ip,
      detail: schema.auditLogs.detail,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .leftJoin(schema.tenants, eq(schema.auditLogs.tenantId, schema.tenants.id))
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(3000);

  const excelRows = rows.map((r) => ({
    "Thời gian": r.createdAt,
    "Hành động": r.action,
    "Đối tượng": r.entityType,
    "Mã đối tượng": r.entityId || "",
    "Tổ chức": r.tenantName || "Hệ thống",
    "Người thực hiện": r.actorName ? `${r.actorName} (${r.actorEmail || ""})` : "Hệ thống",
    IP: r.ip || "",
    "Break-glass": (r.detail as any)?.break_glass ? "CÓ" : "",
    "Chi tiết": r.detail ? JSON.stringify(r.detail).slice(0, 500) : "",
  }));

  const ws = XLSX.utils.json_to_sheet(excelRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "AuditLogs");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/**
 * PDPL Tenant Data Erasure (2-step slug confirmation):
 * Deletes operational PII data belonging to a SUSPENDED tenant while keeping
 * immutable audit_logs intact for compliance (§10.8 Group 7 & Hard Limit #2).
 */
export async function eraseTenantOperationalData(
  actorUserId: string,
  tenantId: string,
  confirmSlug: string,
  reason: string,
  ip?: string | null
) {
  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    const err: any = new Error("Tổ chức không tồn tại");
    err.statusCode = 404;
    err.code = "TENANT_NOT_FOUND";
    throw err;
  }

  if (tenant.status !== "SUSPENDED") {
    const err: any = new Error("Phải tạm khoá tổ chức trước khi xoá dữ liệu theo yêu cầu PDPL.");
    err.statusCode = 422;
    err.code = "TENANT_MUST_BE_SUSPENDED";
    throw err;
  }

  if (confirmSlug.trim() !== tenant.slug) {
    const err: any = new Error(`Slug xác nhận không khớp (yêu cầu nhập chính xác: ${tenant.slug}).`);
    err.statusCode = 422;
    err.code = "CONFIRM_SLUG_MISMATCH";
    throw err;
  }

  if (!reason || reason.trim().length < 5) {
    const err: any = new Error("Vui lòng nhập lý do/văn bản yêu cầu xoá dữ liệu (tối thiểu 5 ký tự).");
    err.statusCode = 422;
    err.code = "REASON_REQUIRED";
    throw err;
  }

  await revokeAllTenantSessions(tenantId, "PDPL_ERASURE");

  // Record permanent anonymized anti-abuse hashes BEFORE deleting tenant operational data (§12, P2-54)
  const [[tenantInfo], tenantUserEmails] = await Promise.all([
    db
      .select({ contactEmail: schema.tenants.contactEmail, contactPhone: schema.tenants.contactPhone })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1),
    db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.tenantId, tenantId)),
  ]);
  await recordTrialAbuseForDeletedTenant({
    tenantId,
    contactEmail: tenantInfo?.contactEmail,
    contactPhone: tenantInfo?.contactPhone,
    adminEmails: tenantUserEmails.map((u) => u.email),
    reason: reason.trim(),
  }).catch(() => {});

  const stats = await db.transaction(async (tx) => {
    const delConsents = await tx
      .delete(schema.registrationConsents)
      .where(eq(schema.registrationConsents.tenantId, tenantId))
      .returning({ id: schema.registrationConsents.id });

    const delEmails = await tx
      .delete(schema.emailLogs)
      .where(eq(schema.emailLogs.tenantId, tenantId))
      .returning({ id: schema.emailLogs.id });

    const delRegs = await tx
      .delete(schema.registrations)
      .where(eq(schema.registrations.tenantId, tenantId))
      .returning({ id: schema.registrations.id });

    const delJobs = await tx
      .delete(schema.jobs)
      .where(eq(schema.jobs.tenantId, tenantId))
      .returning({ id: schema.jobs.id });

    const delDeliveries = await tx
      .delete(schema.integrationDeliveries)
      .where(eq(schema.integrationDeliveries.tenantId, tenantId))
      .returning({ id: schema.integrationDeliveries.id });

    return {
      consentsDeleted: delConsents.length,
      emailLogsDeleted: delEmails.length,
      registrationsDeleted: delRegs.length,
      jobsDeleted: delJobs.length,
      deliveriesDeleted: delDeliveries.length,
    };
  });

  await logAudit({
    tenantId,
    actorUserId,
    action: "tenant.pdpl.data_erased",
    entityType: "tenant",
    entityId: tenantId,
    detail: {
      slug: tenant.slug,
      reason: reason.trim(),
      ...stats,
      auditLogsPreserved: true,
    },
    ip,
  });

  return stats;
}

export async function listTenantDataRequests(tenantId?: string) {
  return await db
    .select({
      id: schema.tenantDataRequests.id,
      tenantId: schema.tenantDataRequests.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      type: schema.tenantDataRequests.type,
      status: schema.tenantDataRequests.status,
      reason: schema.tenantDataRequests.reason,
      requestedBy: schema.tenantDataRequests.requestedBy,
      decidedBy: schema.tenantDataRequests.decidedBy,
      executedAt: schema.tenantDataRequests.executedAt,
      createdAt: schema.tenantDataRequests.createdAt,
      updatedAt: schema.tenantDataRequests.updatedAt,
    })
    .from(schema.tenantDataRequests)
    .leftJoin(schema.tenants, eq(schema.tenantDataRequests.tenantId, schema.tenants.id))
    .where(tenantId ? eq(schema.tenantDataRequests.tenantId, tenantId) : undefined)
    .orderBy(desc(schema.tenantDataRequests.createdAt))
    .limit(100);
}

export async function createTenantDataRequest(
  actorUserId: string,
  tenantId: string,
  input: { type: "EXPORT" | "DELETE"; reason: string },
  ip?: string | null
) {
  if (!["EXPORT", "DELETE"].includes(input.type)) {
    const err: any = new Error("Loại yêu cầu dữ liệu chỉ nhận EXPORT hoặc DELETE.");
    err.statusCode = 422;
    err.code = "VALIDATION_ERROR";
    throw err;
  }
  const cleanReason = input.reason?.trim() || "";
  if (cleanReason.length < 5) {
    const err: any = new Error("Vui lòng nhập lý do/cơ sở pháp lý (tối thiểu 5 ký tự).");
    err.statusCode = 422;
    err.code = "REASON_REQUIRED";
    throw err;
  }

  const [tenant] = await db
    .select({ id: schema.tenants.id, slug: schema.tenants.slug, name: schema.tenants.name })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    const err: any = new Error("Tổ chức không tồn tại");
    err.statusCode = 404;
    err.code = "TENANT_NOT_FOUND";
    throw err;
  }

  const [created] = await db
    .insert(schema.tenantDataRequests)
    .values({
      tenantId: tenant.id,
      type: input.type,
      status: "PENDING",
      requestedBy: actorUserId,
      reason: cleanReason,
    })
    .returning();

  await logAudit({
    tenantId: tenant.id,
    actorUserId,
    action: "tenant.data_request.create",
    entityType: "tenant_data_request",
    entityId: created.id,
    detail: { type: created.type, tenantSlug: tenant.slug, reason: cleanReason },
    ip,
  });

  return created;
}

export async function executeTenantDataRequest(
  actorUserId: string,
  requestId: string,
  input: { action: "APPROVE" | "REJECT" | "EXECUTE"; confirmSlug?: string },
  ip?: string | null
) {
  const [reqRow] = await db
    .select()
    .from(schema.tenantDataRequests)
    .where(eq(schema.tenantDataRequests.id, requestId))
    .limit(1);

  if (!reqRow) {
    const err: any = new Error("Yêu cầu dữ liệu không tồn tại.");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const [tenant] = await db
    .select({ id: schema.tenants.id, slug: schema.tenants.slug, name: schema.tenants.name, status: schema.tenants.status })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, reqRow.tenantId))
    .limit(1);

  if (!tenant) {
    const err: any = new Error("Tổ chức không tồn tại.");
    err.statusCode = 404;
    err.code = "TENANT_NOT_FOUND";
    throw err;
  }

  const nowIso = new Date().toISOString();
  if (input.action === "REJECT") {
    const [updated] = await db
      .update(schema.tenantDataRequests)
      .set({ status: "REJECTED", decidedBy: actorUserId, updatedAt: nowIso })
      .where(eq(schema.tenantDataRequests.id, reqRow.id))
      .returning();

    await logAudit({
      tenantId: tenant.id,
      actorUserId,
      action: "tenant.data_request.reject",
      entityType: "tenant_data_request",
      entityId: reqRow.id,
      detail: { type: reqRow.type, tenantSlug: tenant.slug },
      ip,
    });
    return { request: updated, exportData: null, erasureStats: null };
  }

  if (input.action === "APPROVE") {
    const [updated] = await db
      .update(schema.tenantDataRequests)
      .set({ status: "APPROVED", decidedBy: actorUserId, updatedAt: nowIso })
      .where(eq(schema.tenantDataRequests.id, reqRow.id))
      .returning();
    return { request: updated, exportData: null, erasureStats: null };
  }

  // EXECUTE
  if (reqRow.type === "DELETE") {
    const erasureStats = await eraseTenantOperationalData(
      actorUserId,
      tenant.id,
      input.confirmSlug || "",
      reqRow.reason,
      ip
    );
    const [updated] = await db
      .update(schema.tenantDataRequests)
      .set({ status: "EXECUTED", decidedBy: actorUserId, executedAt: nowIso, updatedAt: nowIso })
      .where(eq(schema.tenantDataRequests.id, reqRow.id))
      .returning();

    await logAudit({
      tenantId: tenant.id,
      actorUserId,
      action: "tenant.data_request.execute",
      entityType: "tenant_data_request",
      entityId: reqRow.id,
      detail: { type: "DELETE", tenantSlug: tenant.slug, erasureStats },
      ip,
    });
    return { request: updated, exportData: null, erasureStats };
  }

  // EXPORT
  const [eventsRows, usersRows, regRows] = await Promise.all([
    db.select().from(schema.events).where(eq(schema.events.tenantId, tenant.id)),
    db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        isActive: schema.users.isActive,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .where(eq(schema.users.tenantId, tenant.id)),
    db.select().from(schema.registrations).where(eq(schema.registrations.tenantId, tenant.id)),
  ]);

  const [updated] = await db
    .update(schema.tenantDataRequests)
    .set({ status: "EXECUTED", decidedBy: actorUserId, executedAt: nowIso, updatedAt: nowIso })
    .where(eq(schema.tenantDataRequests.id, reqRow.id))
    .returning();

  await logAudit({
    tenantId: tenant.id,
    actorUserId,
    action: "tenant.data_request.execute",
    entityType: "tenant_data_request",
    entityId: reqRow.id,
    detail: {
      type: "EXPORT",
      tenantSlug: tenant.slug,
      counts: { events: eventsRows.length, users: usersRows.length, registrations: regRows.length },
    },
    ip,
  });

  return {
    request: updated,
    erasureStats: null,
    exportData: {
      exportedAt: nowIso,
      tenant,
      events: eventsRows,
      users: usersRows,
      registrations: regRows,
    },
  };
}
