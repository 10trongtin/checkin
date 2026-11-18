import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { isBillingEnabled } from "@/lib/billing/config";
import { safeDbQuery } from "@/lib/billing/safe-query";
import { now as billingNow, parseBillingDate } from "@/lib/billing/clock";
import { getBillingStatus, isSelfServeTenant } from "@/lib/billing/plan-catalog";

export interface TenantOverviewAlert {
  id: string;
  severity: "warning" | "error" | "info";
  title: string;
  description: string;
  href: string;
  actionLabel: string;
}

export interface TenantOverviewEventSummary {
  id: string;
  name: string;
  status: string;
  startsAt: string;
  location: string;
  registeredCount: number;
  checkedInCount: number;
  pendingCount: number;
}

export interface TenantAdminOverview {
  totals: {
    registered: number;
    checkedIn: number;
    notArrived: number;
    updatedAtHHmm: string;
  };
  badges: {
    pendingApprovalsCount: number;
    activeAlertsCount: number;
  };
  alerts: TenantOverviewAlert[];
  quickLinks: {
    latestEventId: string | null;
    latestCheckinEventId: string | null;
    latestExportEventId: string | null;
    canCreateEvent: boolean;
  };
  recentEvents: TenantOverviewEventSummary[];
  trialBanner?: {
    show: boolean;
    status?: "TRIAL" | "GRACE" | "FREE";
    daysRemaining: number;
    planExpiresAt: string;
  } | null;
}

async function resolveTrialBanner(tenantId: string): Promise<TenantAdminOverview["trialBanner"]> {
  if (!isBillingEnabled()) return null;
  const [[tenant], paidSubRows] = await Promise.all([
    db
      .select({
        plan: schema.tenants.plan,
        planExpiresAt: schema.tenants.planExpiresAt,
        registrationSource: schema.tenants.registrationSource,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1),
    safeDbQuery(
      db
        .select({ id: schema.subscriptions.id })
        .from(schema.subscriptions)
        .where(
          and(
            eq(schema.subscriptions.tenantId, tenantId),
            eq(schema.subscriptions.status, "ACTIVE")
          )
        )
        .limit(1),
      [] as Array<{ id: string }>
    ),
  ]);

  const billingTenant = tenant
    ? { ...tenant, hasPaidSubscription: paidSubRows.length > 0 }
    : null;
  if (!billingTenant || !isSelfServeTenant(billingTenant)) {
    return null;
  }
  const current = billingNow();
  const status = getBillingStatus(billingTenant, current);
  if (status !== "TRIAL" && status !== "GRACE" && status !== "FREE") {
    return null;
  }
  const expDate = parseBillingDate(tenant?.planExpiresAt);
  const targetMs =
    status === "GRACE" && expDate
      ? expDate.getTime() + 7 * 24 * 60 * 60 * 1000
      : expDate?.getTime() ?? current.getTime();
  const daysRemaining = expDate
    ? Math.max(0, Math.ceil((targetMs - current.getTime()) / (24 * 60 * 60 * 1000)))
    : 0;
  return {
    show: true,
    status,
    daysRemaining,
    planExpiresAt: tenant?.planExpiresAt || "",
  };
}

function getVietnamHHmm(date: Date): string {
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

/**
 * Resolve accessible non-deleted event rows for the current tenant user (§11, §10.9).
 * ADMIN sees all tenant non-deleted events; non-ADMIN sees only events in event_assignments.
 */
export async function getAccessibleTenantEventIds(
  tenantId: string,
  userId: string,
  role: string
): Promise<string[] | null> {
  if (role === "ADMIN") {
    return null; // null = unrestricted within tenant (still strictly filtered by tenantId)
  }
  const assignments = await db
    .select({ eventId: schema.eventAssignments.eventId })
    .from(schema.eventAssignments)
    .where(
      and(
        eq(schema.eventAssignments.tenantId, tenantId),
        eq(schema.eventAssignments.userId, userId)
      )
    );
  return assignments.map((a) => a.eventId);
}

/**
 * Aggregate Tenant Admin Overview (3 big numbers + alerts + quick action IDs + menu badges) (§10.9, §18.17).
 */
export async function getTenantAdminOverview(
  tenantId: string,
  userId: string,
  role: string
): Promise<TenantAdminOverview> {
  const assignedIds = await getAccessibleTenantEventIds(tenantId, userId, role);
  const trialBanner = await resolveTrialBanner(tenantId);

  const emptyResult: TenantAdminOverview = {
    totals: {
      registered: 0,
      checkedIn: 0,
      notArrived: 0,
      updatedAtHHmm: getVietnamHHmm(new Date()),
    },
    badges: {
      pendingApprovalsCount: 0,
      activeAlertsCount: 0,
    },
    alerts: [],
    quickLinks: {
      latestEventId: null,
      latestCheckinEventId: null,
      latestExportEventId: null,
      canCreateEvent: role === "ADMIN" || role === "EVENT_MANAGER",
    },
    recentEvents: [],
    trialBanner,
  };

  if (assignedIds !== null && assignedIds.length === 0) {
    return emptyResult;
  }

  const eventFilterConditions = [
    eq(schema.events.tenantId, tenantId),
    ne(schema.events.status, "DELETED"),
  ];
  if (assignedIds !== null) {
    eventFilterConditions.push(inArray(schema.events.id, assignedIds));
  }

  const tenantEvents = await db
    .select({
      id: schema.events.id,
      name: schema.events.name,
      status: schema.events.status,
      startsAt: schema.events.startsAt,
      location: schema.events.location,
    })
    .from(schema.events)
    .where(and(...eventFilterConditions))
    .orderBy(desc(schema.events.startsAt));

  if (tenantEvents.length === 0) {
    return emptyResult;
  }

  const eventIds = tenantEvents.map((e) => e.id);
  const now = new Date();
  const in48hIso = new Date(now.getTime() + 48 * 3600 * 1000).toISOString();
  const ago24hIso = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

  const [regGroups, emailFailRows, assignmentRows] = await Promise.all([
    db
      .select({
        eventId: schema.registrations.eventId,
        status: schema.registrations.status,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          inArray(schema.registrations.eventId, eventIds)
        )
      )
      .groupBy(schema.registrations.eventId, schema.registrations.status),

    db
      .select({
        eventId: schema.emailLogs.eventId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.emailLogs)
      .where(
        and(
          eq(schema.emailLogs.tenantId, tenantId),
          inArray(schema.emailLogs.eventId, eventIds),
          or(
            eq(schema.emailLogs.status, "FAILED"),
            eq(schema.emailLogs.status, "BOUNCED")
          ),
          gte(schema.emailLogs.createdAt, ago24hIso)
        )
      )
      .groupBy(schema.emailLogs.eventId),

    db
      .select({
        eventId: schema.eventAssignments.eventId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.eventAssignments)
      .where(
        and(
          eq(schema.eventAssignments.tenantId, tenantId),
          inArray(schema.eventAssignments.eventId, eventIds),
          eq(schema.eventAssignments.assignmentRole, "RECEPTIONIST")
        )
      )
      .groupBy(schema.eventAssignments.eventId),
  ]);

  let totalRegistered = 0;
  let totalCheckedIn = 0;
  let totalNotArrived = 0;
  let totalPendingApprovals = 0;

  const perEventMap = new Map<
    string,
    { registered: number; checkedIn: number; pending: number }
  >();

  for (const row of regGroups) {
    const entry = perEventMap.get(row.eventId) || {
      registered: 0,
      checkedIn: 0,
      pending: 0,
    };
    const c = Number(row.count || 0);
    if (row.status === "REGISTERED") {
      entry.registered += c;
      totalRegistered += c;
      totalNotArrived += c;
    } else if (row.status === "CHECKED_IN") {
      entry.registered += c;
      entry.checkedIn += c;
      totalRegistered += c;
      totalCheckedIn += c;
    } else if (row.status === "PENDING_APPROVAL") {
      entry.pending += c;
      totalPendingApprovals += c;
    }
    perEventMap.set(row.eventId, entry);
  }

  const receptionistCountMap = new Map<string, number>();
  for (const row of assignmentRows) {
    receptionistCountMap.set(row.eventId, Number(row.count || 0));
  }

  const alerts: TenantOverviewAlert[] = [];

  // Alert 1: Pending approvals
  if (totalPendingApprovals > 0) {
    const firstPendingEvent = tenantEvents.find(
      (e) => (perEventMap.get(e.id)?.pending || 0) > 0
    );
    alerts.push({
      id: "pending-approvals",
      severity: "warning",
      title: `${totalPendingApprovals} đăng ký đang chờ duyệt`,
      description: firstPendingEvent
        ? `Cần duyệt để khách nhận vé QR (ưu tiên: ${firstPendingEvent.name}).`
        : "Kiểm tra và duyệt đăng ký đang chờ.",
      href: firstPendingEvent
        ? `/admin/events/${firstPendingEvent.id}/approvals`
        : "/admin/events",
      actionLabel: "Mở danh sách chờ duyệt",
    });
  }

  // Alert 2: Email failures in last 24h
  const totalEmailFailures = emailFailRows.reduce(
    (sum, r) => sum + Number(r.count || 0),
    0
  );
  if (totalEmailFailures > 0) {
    const firstFailEventId = emailFailRows[0]?.eventId;
    alerts.push({
      id: "email-failures-24h",
      severity: "error",
      title: `${totalEmailFailures} email gửi chưa thành công (24 giờ qua)`,
      description:
        "Kiểm tra danh sách đăng ký để gửi lại thiệp mời hoặc cập nhật địa chỉ email khách.",
      href: firstFailEventId
        ? `/admin/events/${firstFailEventId}/registrations`
        : "/admin/settings/email",
      actionLabel: "Xem danh sách gửi lại",
    });
  }

  // Alert 3: Upcoming OPEN events within 48h missing receptionist assignment
  const upcomingOpenMissingRecep = tenantEvents.find(
    (e) =>
      e.status === "OPEN" &&
      e.startsAt >= now.toISOString() &&
      e.startsAt <= in48hIso &&
      (receptionistCountMap.get(e.id) || 0) === 0
  );
  if (upcomingOpenMissingRecep) {
    alerts.push({
      id: `upcoming-recep-${upcomingOpenMissingRecep.id}`,
      severity: "warning",
      title: `Sự kiện "${upcomingOpenMissingRecep.name}" sắp diễn ra chưa gán lễ tân`,
      description:
        "Gán ít nhất 1 tài khoản lễ tân để quét mã QR tại quầy ngày sự kiện.",
      href: "/admin/users",
      actionLabel: "Gán lễ tân ngay",
    });
  }

  const openOrClosedEvents = tenantEvents.filter(
    (e) => e.status === "OPEN" || e.status === "CLOSED"
  );
  const primaryEvent = openOrClosedEvents[0] || tenantEvents[0] || null;
  const openEvent = tenantEvents.find((e) => e.status === "OPEN") || primaryEvent;

  const recentEvents: TenantOverviewEventSummary[] = tenantEvents
    .slice(0, 5)
    .map((ev) => {
      const counts = perEventMap.get(ev.id) || {
        registered: 0,
        checkedIn: 0,
        pending: 0,
      };
      return {
        id: ev.id,
        name: ev.name,
        status: ev.status,
        startsAt: ev.startsAt,
        location: ev.location,
        registeredCount: counts.registered,
        checkedInCount: counts.checkedIn,
        pendingCount: counts.pending,
      };
    });

  return {
    totals: {
      registered: totalRegistered,
      checkedIn: totalCheckedIn,
      notArrived: totalNotArrived,
      updatedAtHHmm: getVietnamHHmm(now),
    },
    badges: {
      pendingApprovalsCount: totalPendingApprovals,
      activeAlertsCount: alerts.length,
    },
    alerts,
    quickLinks: {
      latestEventId: primaryEvent?.id || null,
      latestCheckinEventId: openEvent?.id || null,
      latestExportEventId: primaryEvent?.id || null,
      canCreateEvent: role === "ADMIN" || role === "EVENT_MANAGER",
    },
    recentEvents,
    trialBanner,
  };
}
