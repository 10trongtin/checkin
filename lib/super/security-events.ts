import { and, desc, eq, gte, ilike, lte, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";
import { auditLogs, loginHistory, tenants, users } from "@/db/schema";

export type SecurityEventType =
  | "LOGIN_FAILED"
  | "LOGIN_SUCCESS"
  | "LOCKDOWN"
  | "TOTP"
  | "BREAK_GLASS"
  | "ROLE_CHANGE"
  | "PASSWORD_RESET"
  | "IMPERSONATE"
  | "RESTORE"
  | "DSR"
  | "BULK_OP"
  | "OTHER";

export type SecuritySeverity = "INFO" | "WARN" | "CRITICAL";

export interface SecurityEventItem {
  id: string;
  source: "AUDIT_LOG" | "LOGIN_HISTORY";
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  action: string;
  actorUserId: string | null;
  actorEmail: string | null;
  tenantId: string | null;
  tenantName: string | null;
  ip: string | null;
  userAgent: string | null;
  summary: string;
  detail: Record<string, any>;
  createdAt: string;
}

export interface SecurityEventsFilter {
  eventType?: string;
  severity?: string;
  ip?: string;
  tenantId?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

function classifyAuditAction(action: string): {
  eventType: SecurityEventType;
  severity: SecuritySeverity;
} {
  const upper = action.toUpperCase();
  if (upper.includes("LOCKDOWN")) return { eventType: "LOCKDOWN", severity: "CRITICAL" };
  if (upper.includes("2FA") || upper.includes("TOTP"))
    return { eventType: "TOTP", severity: upper.includes("FAIL") ? "WARN" : "INFO" };
  if (upper.includes("BREAK_GLASS")) return { eventType: "BREAK_GLASS", severity: "CRITICAL" };
  if (upper.includes("IMPERSONATE")) return { eventType: "IMPERSONATE", severity: "WARN" };
  if (upper.includes("PASSWORD") || upper.includes("RESET_PASSWORD"))
    return { eventType: "PASSWORD_RESET", severity: "WARN" };
  if (upper.includes("ROLE") || upper.includes("ADMIN_CREATED") || upper.includes("ADMIN_UPDATED"))
    return { eventType: "ROLE_CHANGE", severity: "WARN" };
  if (upper.includes("RESTORE") || upper.includes("SNAPSHOT"))
    return { eventType: "RESTORE", severity: "WARN" };
  if (upper.includes("DSR") || upper.includes("DATA_SUBJECT"))
    return { eventType: "DSR", severity: "INFO" };
  if (upper.includes("BULK_")) return { eventType: "BULK_OP", severity: "INFO" };
  if (upper.includes("HARD_DELETE")) return { eventType: "OTHER", severity: "CRITICAL" };
  return { eventType: "OTHER", severity: "INFO" };
}

const SECURITY_ACTION_KEYWORDS = [
  "LOGIN",
  "LOCKDOWN",
  "2FA",
  "TOTP",
  "BREAK_GLASS",
  "IMPERSONATE",
  "PASSWORD",
  "ROLE",
  "ADMIN_",
  "RESTORE",
  "SNAPSHOT",
  "DSR",
  "DATA_SUBJECT",
  "BULK_",
  "HARD_DELETE",
  "SUSPEND",
  "INCIDENT",
];

function isSecurityRelevantAuditAction(action: string): boolean {
  const upper = action.toUpperCase();
  return SECURITY_ACTION_KEYWORDS.some((kw) => upper.includes(kw));
}

export async function listSecurityEvents(filters: SecurityEventsFilter = {}) {
  const page = Math.max(1, Number(filters.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize || 20)));

  const auditConds: any[] = [];
  const loginConds: any[] = [];

  if (filters.tenantId) {
    auditConds.push(eq(auditLogs.tenantId, filters.tenantId));
    loginConds.push(eq(loginHistory.tenantId, filters.tenantId));
  }
  if (filters.ip) {
    auditConds.push(ilike(auditLogs.ip, `%${filters.ip}%`));
    loginConds.push(ilike(loginHistory.ip, `%${filters.ip}%`));
  }
  if (filters.from) {
    auditConds.push(gte(auditLogs.createdAt, filters.from));
    loginConds.push(gte(loginHistory.createdAt, filters.from));
  }
  if (filters.to) {
    auditConds.push(lte(auditLogs.createdAt, filters.to));
    loginConds.push(lte(loginHistory.createdAt, filters.to));
  }

  const [auditRows, loginRows] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        actorUserId: auditLogs.actorUserId,
        actorEmail: users.email,
        tenantId: auditLogs.tenantId,
        tenantName: tenants.name,
        ip: auditLogs.ip,
        detail: auditLogs.detail,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .leftJoin(tenants, eq(auditLogs.tenantId, tenants.id))
      .where(auditConds.length ? and(...auditConds) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(400),
    db
      .select({
        id: loginHistory.id,
        userId: loginHistory.userId,
        userEmail: users.email,
        tenantId: loginHistory.tenantId,
        tenantName: tenants.name,
        ip: loginHistory.ip,
        userAgent: loginHistory.userAgent,
        success: loginHistory.success,
        createdAt: loginHistory.createdAt,
      })
      .from(loginHistory)
      .leftJoin(users, eq(loginHistory.userId, users.id))
      .leftJoin(tenants, eq(loginHistory.tenantId, tenants.id))
      .where(loginConds.length ? and(...loginConds) : undefined)
      .orderBy(desc(loginHistory.createdAt))
      .limit(400),
  ]);

  const combined: SecurityEventItem[] = [];

  for (const row of auditRows) {
    if (!isSecurityRelevantAuditAction(row.action)) continue;
    const { eventType, severity } = classifyAuditAction(row.action);
    combined.push({
      id: `audit_${row.id}`,
      source: "AUDIT_LOG",
      eventType,
      severity,
      action: row.action,
      actorUserId: row.actorUserId,
      actorEmail: row.actorEmail ?? null,
      tenantId: row.tenantId,
      tenantName: row.tenantName ?? null,
      ip: row.ip ?? null,
      userAgent: null,
      summary: `${row.action} (${row.entityType})`,
      detail: (row.detail as Record<string, any>) ?? {},
      createdAt: row.createdAt,
    });
  }

  for (const row of loginRows) {
    const eventType: SecurityEventType = row.success ? "LOGIN_SUCCESS" : "LOGIN_FAILED";
    const severity: SecuritySeverity = row.success ? "INFO" : "WARN";
    combined.push({
      id: `login_${row.id}`,
      source: "LOGIN_HISTORY",
      eventType,
      severity,
      action: row.success ? "AUTH_LOGIN_SUCCESS" : "AUTH_LOGIN_FAILED",
      actorUserId: row.userId ?? null,
      actorEmail: row.userEmail ?? null,
      tenantId: row.tenantId ?? null,
      tenantName: row.tenantName ?? null,
      ip: row.ip ?? null,
      userAgent: row.userAgent ?? null,
      summary: row.success
        ? `Đăng nhập thành công${row.userEmail ? `: ${row.userEmail}` : ""}`
        : `Đăng nhập thất bại${row.userEmail ? `: ${row.userEmail}` : ""}`,
      detail: { success: row.success, userAgent: row.userAgent },
      createdAt: row.createdAt,
    });
  }

  combined.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

  const qLower = filters.q?.trim().toLowerCase() || "";
  const filtered = combined.filter((item) => {
    if (filters.eventType && filters.eventType !== "ALL" && item.eventType !== filters.eventType) {
      return false;
    }
    if (filters.severity && filters.severity !== "ALL" && item.severity !== filters.severity) {
      return false;
    }
    if (qLower) {
      const hay = `${item.action} ${item.actorEmail || ""} ${item.tenantName || ""} ${item.ip || ""} ${item.summary}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const offset = (page - 1) * pageSize;
  const items = filtered.slice(offset, offset + pageSize);

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
  };
}

export async function exportSecurityEventsExcelBuffer(filters: SecurityEventsFilter = {}) {
  const result = await listSecurityEvents({ ...filters, page: 1, pageSize: 500 });
  const rows = result.items.map((item) => ({
    "Thời gian": item.createdAt,
    "Nguồn": item.source,
    "Loại sự kiện": item.eventType,
    "Mức độ": item.severity,
    "Hành động": item.action,
    "Tài khoản": item.actorEmail || "",
    "Tổ chức": item.tenantName || "",
    "IP": item.ip || "",
    "Mô tả": item.summary,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "SecurityEvents");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
