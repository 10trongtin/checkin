import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { getSystemSettings } from "@/lib/super/system-settings";

function sanitizeErrorSummary(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "[email]")
    .replace(/\b0\d{9}\b/g, "[phone]")
    .slice(0, 240);
}

export async function getSuperOpsSnapshot(filters?: {
  jobStatus?: string;
  jobType?: string;
  tenantId?: string;
}) {
  const now = new Date();
  const last24hIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const last7dIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const overdueCutoffIso = new Date(now.getTime() - 15 * 60 * 1000).toISOString();

  // 1. Jobs queue
  const jobConds: any[] = [];
  if (filters?.jobStatus) jobConds.push(eq(schema.jobs.status, filters.jobStatus as any));
  if (filters?.jobType) jobConds.push(eq(schema.jobs.type, filters.jobType as any));
  if (filters?.tenantId) jobConds.push(eq(schema.jobs.tenantId, filters.tenantId));

  const jobRows = await db
    .select({
      id: schema.jobs.id,
      tenantId: schema.jobs.tenantId,
      tenantName: schema.tenants.name,
      type: schema.jobs.type,
      status: schema.jobs.status,
      attempts: schema.jobs.attempts,
      runAfter: schema.jobs.runAfter,
      lastError: schema.jobs.lastError,
      createdAt: schema.jobs.createdAt,
      updatedAt: schema.jobs.updatedAt,
    })
    .from(schema.jobs)
    .leftJoin(schema.tenants, eq(schema.jobs.tenantId, schema.tenants.id))
    .where(jobConds.length > 0 ? and(...jobConds) : undefined)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(50);

  const [jobStats] = await db
    .select({
      queued: sql<number>`count(*) filter (where ${schema.jobs.status} = 'QUEUED')::int`,
      running: sql<number>`count(*) filter (where ${schema.jobs.status} = 'RUNNING')::int`,
      failed: sql<number>`count(*) filter (where ${schema.jobs.status} = 'FAILED')::int`,
      succeeded24h: sql<number>`count(*) filter (where ${schema.jobs.status} = 'SUCCEEDED' AND ${schema.jobs.updatedAt} >= ${last24hIso}::timestamptz)::int`,
      overdue: sql<number>`count(*) filter (where ${schema.jobs.status} = 'QUEUED' AND ${schema.jobs.runAfter} < ${overdueCutoffIso}::timestamptz)::int`,
    })
    .from(schema.jobs);

  // 2. Email logs summary + recent failures
  const [emailSummary] = await db
    .select({
      sent24h: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'SENT' AND ${schema.emailLogs.createdAt} >= ${last24hIso}::timestamptz)::int`,
      failed24h: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'FAILED' AND ${schema.emailLogs.createdAt} >= ${last24hIso}::timestamptz)::int`,
      sent7d: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'SENT' AND ${schema.emailLogs.createdAt} >= ${last7dIso}::timestamptz)::int`,
      failed7d: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'FAILED' AND ${schema.emailLogs.createdAt} >= ${last7dIso}::timestamptz)::int`,
    })
    .from(schema.emailLogs);

  const emailErrors = await db
    .select({
      id: schema.emailLogs.id,
      tenantId: schema.emailLogs.tenantId,
      tenantName: schema.tenants.name,
      eventId: schema.emailLogs.eventId,
      type: schema.emailLogs.type,
      sentBy: schema.emailLogs.sentBy,
      errorMessage: schema.emailLogs.errorMessage,
      createdAt: schema.emailLogs.createdAt,
    })
    .from(schema.emailLogs)
    .leftJoin(schema.tenants, eq(schema.emailLogs.tenantId, schema.tenants.id))
    .where(and(eq(schema.emailLogs.status, "FAILED"), gte(schema.emailLogs.createdAt, last7dIso)))
    .orderBy(desc(schema.emailLogs.createdAt))
    .limit(25);

  // 3. Integration webhook deliveries summary + recent failures
  const webhookFailures = await db
    .select({
      id: schema.integrationDeliveries.id,
      tenantId: schema.integrationDeliveries.tenantId,
      tenantName: schema.tenants.name,
      eventKind: schema.integrationDeliveries.eventKind,
      status: schema.integrationDeliveries.status,
      attempts: schema.integrationDeliveries.attempts,
      lastError: schema.integrationDeliveries.lastError,
      updatedAt: schema.integrationDeliveries.updatedAt,
    })
    .from(schema.integrationDeliveries)
    .leftJoin(schema.tenants, eq(schema.integrationDeliveries.tenantId, schema.tenants.id))
    .where(eq(schema.integrationDeliveries.status, "FAILED"))
    .orderBy(desc(schema.integrationDeliveries.updatedAt))
    .limit(25);

  // 4. DB table row usage + invitation assets storage count
  const [
    [tenantsRow],
    [usersRow],
    [eventsRow],
    [regsRow],
    [emailsRow],
    [auditsRow],
    [jobsRow],
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(schema.tenants),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.users),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.events),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.registrations),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.emailLogs),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.auditLogs),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.jobs),
  ]);

  const tableUsage = {
    tenants_count: tenantsRow?.count ?? 0,
    users_count: usersRow?.count ?? 0,
    events_count: eventsRow?.count ?? 0,
    registrations_count: regsRow?.count ?? 0,
    email_logs_count: emailsRow?.count ?? 0,
    audit_logs_count: auditsRow?.count ?? 0,
    jobs_count: jobsRow?.count ?? 0,
  };

  const storageAssets = await db
    .select({
      totalWithCard: sql<number>`count(*) filter (where ${schema.registrations.invitationImageUrl} IS NOT NULL)::int`,
    })
    .from(schema.registrations);

  const sysSettings = await getSystemSettings();

  return {
    cronHealth: sysSettings.cronHealth || {},
    jobStats: jobStats || { queued: 0, running: 0, failed: 0, succeeded24h: 0, overdue: 0 },
    jobs: jobRows.map((j) => ({
      ...j,
      lastError: sanitizeErrorSummary(j.lastError),
    })),
    emailSummary: emailSummary || { sent24h: 0, failed24h: 0, sent7d: 0, failed7d: 0 },
    emailErrors: emailErrors.map((e) => ({
      ...e,
      errorMessage: sanitizeErrorSummary(e.errorMessage),
    })),
    webhookFailures: webhookFailures.map((w) => ({
      ...w,
      lastError: sanitizeErrorSummary(w.lastError),
    })),
    storageAndDb: {
      tables: tableUsage,
      invitationCardsStored: storageAssets[0]?.totalWithCard ?? 0,
    },
  };
}

export async function retrySuperJob(actorUserId: string, jobId: string, ip?: string | null) {
  const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1);
  if (!job) {
    const err: any = new Error("Job không tồn tại");
    err.statusCode = 404;
    err.code = "JOB_NOT_FOUND";
    throw err;
  }

  const nowIso = new Date().toISOString();
  const [updated] = await db
    .update(schema.jobs)
    .set({
      status: "QUEUED",
      runAfter: nowIso,
      attempts: 0,
      lastError: null,
      updatedAt: nowIso,
    })
    .where(eq(schema.jobs.id, jobId))
    .returning();

  await logAudit({
    tenantId: job.tenantId,
    actorUserId,
    action: "super.job.retry",
    entityType: "job",
    entityId: job.id,
    detail: { type: job.type, previousStatus: job.status },
    ip,
  });

  return updated;
}

export async function purgeStaleFailedJobs(actorUserId: string, daysOld = 7, ip?: string | null) {
  const cutoffIso = new Date(Date.now() - Math.max(1, daysOld) * 24 * 60 * 60 * 1000).toISOString();
  const deleted = await db
    .delete(schema.jobs)
    .where(and(eq(schema.jobs.status, "FAILED"), lt(schema.jobs.updatedAt, cutoffIso)))
    .returning({ id: schema.jobs.id });

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "super.jobs.purge_failed",
    entityType: "job",
    entityId: null,
    detail: { count: deleted.length, cutoffIso },
    ip,
  });

  return { deletedCount: deleted.length };
}

export async function retrySuperWebhookDelivery(
  actorUserId: string,
  deliveryId: string,
  ip?: string | null
) {
  const [row] = await db
    .select()
    .from(schema.integrationDeliveries)
    .where(eq(schema.integrationDeliveries.id, deliveryId))
    .limit(1);
  if (!row) {
    const err: any = new Error("Delivery log không tồn tại");
    err.statusCode = 404;
    err.code = "DELIVERY_NOT_FOUND";
    throw err;
  }

  const nowIso = new Date().toISOString();
  const [updated] = await db
    .update(schema.integrationDeliveries)
    .set({
      status: "QUEUED",
      lastError: null,
      updatedAt: nowIso,
    })
    .where(eq(schema.integrationDeliveries.id, deliveryId))
    .returning();

  await logAudit({
    tenantId: row.tenantId,
    actorUserId,
    action: "super.webhook_delivery.retry",
    entityType: "integration_delivery",
    entityId: row.id,
    detail: { eventKind: row.eventKind, previousStatus: row.status },
    ip,
  });

  return updated;
}
