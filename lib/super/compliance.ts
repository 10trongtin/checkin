import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { revokeAllTenantSessions } from "@/lib/auth/sessions";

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
