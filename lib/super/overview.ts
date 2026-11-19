import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { computePlanExpiryAlert, getHoChiMinhMonthStartIso } from "@/lib/super/tenants";
import { getSystemSettings } from "@/lib/super/system-settings";
import { resolveEmailRoute } from "@/lib/email/service";

function getHoChiMinhDayStartIso(nowDate = new Date()): string {
  const vnYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(nowDate);
  return new Date(`${vnYmd}T00:00:00+07:00`).toISOString();
}

export async function getPlatformOverview() {
  const now = new Date();
  const nowIso = now.toISOString();
  const dayStartIso = getHoChiMinhDayStartIso(now);
  const monthStartIso = getHoChiMinhMonthStartIso(now);
  const last24hIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const overdueCutoffIso = new Date(now.getTime() - 15 * 60 * 1000).toISOString();

  const [tenantAgg] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${schema.tenants.status} = 'ACTIVE')::int`,
      suspended: sql<number>`count(*) filter (where ${schema.tenants.status} = 'SUSPENDED')::int`,
    })
    .from(schema.tenants);

  const [eventAgg] = await db
    .select({
      openCount: sql<number>`count(*) filter (where ${schema.events.status} = 'OPEN')::int`,
      totalCount: sql<number>`count(*) filter (where ${schema.events.status} <> 'DELETED')::int`,
    })
    .from(schema.events);

  const [regAgg] = await db
    .select({
      thisMonth: sql<number>`count(*) filter (where ${schema.registrations.createdAt} >= ${monthStartIso}::timestamptz)::int`,
      checkedInToday: sql<number>`count(*) filter (where ${schema.registrations.checkedInAt} IS NOT NULL AND ${schema.registrations.checkedInAt} >= ${dayStartIso}::timestamptz)::int`,
    })
    .from(schema.registrations);

  const [emailAgg] = await db
    .select({
      failed24h: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'FAILED' AND ${schema.emailLogs.createdAt} >= ${last24hIso}::timestamptz)::int`,
      sent24h: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'SENT' AND ${schema.emailLogs.createdAt} >= ${last24hIso}::timestamptz)::int`,
    })
    .from(schema.emailLogs);

  const [jobAgg] = await db
    .select({
      queued: sql<number>`count(*) filter (where ${schema.jobs.status} = 'QUEUED')::int`,
      running: sql<number>`count(*) filter (where ${schema.jobs.status} = 'RUNNING')::int`,
      failed: sql<number>`count(*) filter (where ${schema.jobs.status} = 'FAILED')::int`,
      overdue: sql<number>`count(*) filter (where ${schema.jobs.status} = 'QUEUED' AND ${schema.jobs.runAfter} < ${overdueCutoffIso}::timestamptz)::int`,
    })
    .from(schema.jobs);

  const [securityAgg] = await db
    .select({
      tempLockedUsers: sql<number>`count(*) filter (where ${schema.users.lockedUntilAt} IS NOT NULL AND ${schema.users.lockedUntilAt} > ${nowIso}::timestamptz)::int`,
      pendingInvites: sql<number>`count(*) filter (where ${schema.users.inviteState} <> 'ACCEPTED')::int`,
    })
    .from(schema.users);

  const [loginLockAgg] = await db
    .select({
      lockedEvents24h: sql<number>`count(*)::int`,
    })
    .from(schema.auditLogs)
    .where(
      and(
        eq(schema.auditLogs.action, "auth.login.locked"),
        gte(schema.auditLogs.createdAt, last24hIso)
      )
    );

  // Evaluate tenant alerts: expiring <=30d and quota reached/exceeded
  const allTenants = await db.select().from(schema.tenants);
  const openEventsByTenant = await db
    .select({
      tenantId: schema.events.tenantId,
      openCount: sql<number>`count(*)::int`,
    })
    .from(schema.events)
    .where(eq(schema.events.status, "OPEN"))
    .groupBy(schema.events.tenantId);

  const usersByTenant = await db
    .select({
      tenantId: schema.users.tenantId,
      activeCount: sql<number>`count(*) filter (where ${schema.users.isActive} = true)::int`,
    })
    .from(schema.users)
    .groupBy(schema.users.tenantId);

  const openMap = new Map(openEventsByTenant.map((r) => [r.tenantId, r.openCount]));
  const userMap = new Map(
    usersByTenant.filter((r) => r.tenantId).map((r) => [r.tenantId!, r.activeCount])
  );

  const expiringTenants: Array<{
    id: string;
    name: string;
    slug: string;
    level: string;
    daysRemaining: number | null;
    planExpiresAt: string | null;
  }> = [];

  const quotaAlertTenants: Array<{
    id: string;
    name: string;
    slug: string;
    reason: string;
  }> = [];

  for (const t of allTenants) {
    const expiry = computePlanExpiryAlert(t.planExpiresAt);
    if (expiry.level !== "NONE") {
      expiringTenants.push({
        id: t.id,
        name: t.name,
        slug: t.slug,
        level: expiry.level,
        daysRemaining: expiry.daysRemaining,
        planExpiresAt: t.planExpiresAt,
      });
    }

    const { limits } = await getTenantPlanLimits(t.id);
    const openCnt = openMap.get(t.id) ?? 0;
    const usrCnt = userMap.get(t.id) ?? 0;
    const reasons: string[] = [];
    if (Number.isFinite(limits.maxOpenEvents) && openCnt >= limits.maxOpenEvents) {
      reasons.push(`Sự kiện OPEN ${openCnt}/${limits.maxOpenEvents}`);
    }
    if (Number.isFinite(limits.maxUsers) && usrCnt >= limits.maxUsers) {
      reasons.push(`Tài khoản ${usrCnt}/${limits.maxUsers}`);
    }
    if (reasons.length > 0) {
      quotaAlertTenants.push({
        id: t.id,
        name: t.name,
        slug: t.slug,
        reason: reasons.join(" · "),
      });
    }
  }

  const sysSettings = await getSystemSettings();
  let systemEmailHealthError: string | null = null;
  if (sysSettings.cronHealth?.systemEmailHealth?.status === "ERROR") {
    systemEmailHealthError =
      sysSettings.cronHealth.systemEmailHealth.errorMessage ||
      "Cấu hình email hệ thống đang gặp lỗi";
  } else {
    const sysRouteCheck = await resolveEmailRoute("SYSTEM_CRITICAL", null, null, {
      strictSystemConfig: true,
    }).catch(() => null);
    if (sysRouteCheck?.misconfiguredError) {
      systemEmailHealthError = sysRouteCheck.misconfiguredError;
    }
  }

  return {
    generatedAt: nowIso,
    metrics: {
      tenantsTotal: tenantAgg?.total ?? 0,
      tenantsActive: tenantAgg?.active ?? 0,
      tenantsSuspended: tenantAgg?.suspended ?? 0,
      eventsOpen: eventAgg?.openCount ?? 0,
      eventsTotal: eventAgg?.totalCount ?? 0,
      registrationsThisMonth: regAgg?.thisMonth ?? 0,
      checkedInToday: regAgg?.checkedInToday ?? 0,
      emailErrors24h: emailAgg?.failed24h ?? 0,
      emailSent24h: emailAgg?.sent24h ?? 0,
      queuePending: (jobAgg?.queued ?? 0) + (jobAgg?.running ?? 0),
      queueFailed: jobAgg?.failed ?? 0,
      queueOverdue: jobAgg?.overdue ?? 0,
    },
    alerts: {
      expiringTenantsCount: expiringTenants.length,
      expiringTenants: expiringTenants.slice(0, 10),
      quotaAlertTenantsCount: quotaAlertTenants.length,
      quotaAlertTenants: quotaAlertTenants.slice(0, 10),
      emailErrors24h: emailAgg?.failed24h ?? 0,
      queueIssueCount: (jobAgg?.failed ?? 0) + (jobAgg?.overdue ?? 0),
      tempLockedUsersCount: securityAgg?.tempLockedUsers ?? 0,
      pendingInvitesCount: securityAgg?.pendingInvites ?? 0,
      loginLockedEvents24h: loginLockAgg?.lockedEvents24h ?? 0,
      cronHealth: sysSettings.cronHealth || {},
      ...(systemEmailHealthError ? { systemEmailHealthError } : {}),
      billingAlerts: await import("./billing")
        .then((m) => m.getSuperBillingAlertCounts())
        .catch(() => ({
          unmatchedCount: 0,
          staleOrdersCount: 0,
          pendingRefundsCount: 0,
          expiringPromosCount: 0,
        })),
    },
  };
}
