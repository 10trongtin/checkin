import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, desc, gte, lte } from "drizzle-orm";

export interface AuditLogParams {
  tenantId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  detail?: Record<string, any>;
  ip?: string | null;
}

/**
 * Records an immutable audit log entry in the database (§9.1, §10.6, §12.4, §17.8).
 */
export async function logAudit(params: AuditLogParams): Promise<void> {
  try {
    await db.insert(schema.auditLogs).values({
      tenantId: params.tenantId || null,
      actorUserId: params.actorUserId || null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId || null,
      detail: params.detail || {},
      ip: params.ip || null,
    });
  } catch (error) {
    // Log error to console without breaking parent business operation, but preserve log visibility
    console.error("[AUDIT_LOG_ERROR] Failed to record audit log:", error);
  }
}

export interface ListAuditLogsOptions {
  tenantId?: string;
  actorUserId?: string;
  entityType?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

/**
 * Lists audit logs within a tenant (or system-wide for Super Admin) (§10.6).
 */
export async function listAuditLogs(options: ListAuditLogsOptions) {
  const conditions = [];

  if (options.tenantId) {
    conditions.push(eq(schema.auditLogs.tenantId, options.tenantId));
  }
  if (options.actorUserId) {
    conditions.push(eq(schema.auditLogs.actorUserId, options.actorUserId));
  }
  if (options.entityType) {
    conditions.push(eq(schema.auditLogs.entityType, options.entityType));
  }
  if (options.action) {
    conditions.push(eq(schema.auditLogs.action, options.action));
  }
  if (options.from) {
    conditions.push(gte(schema.auditLogs.createdAt, options.from));
  }
  if (options.to) {
    conditions.push(lte(schema.auditLogs.createdAt, options.to));
  }

  const query = db
    .select({
      id: schema.auditLogs.id,
      tenantId: schema.auditLogs.tenantId,
      actorUserId: schema.auditLogs.actorUserId,
      actorName: schema.users.name,
      actorEmail: schema.users.email,
      actorRole: schema.users.role,
      action: schema.auditLogs.action,
      entityType: schema.auditLogs.entityType,
      entityId: schema.auditLogs.entityId,
      detail: schema.auditLogs.detail,
      ip: schema.auditLogs.ip,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(options.limit || 50)
    .offset(options.offset || 0);

  if (conditions.length > 0) {
    return await query.where(and(...conditions));
  }

  return await query;
}
