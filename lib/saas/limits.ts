import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, gt, inArray, isNull, not, notInArray, or, sql } from "drizzle-orm";
import { now, nowIso } from "@/lib/billing/clock";
import { isBillingEnabled } from "@/lib/billing/config";
import { safeDbQuery } from "@/lib/billing/safe-query";
import { can, loadCanContext, type GrantableFeature } from "@/lib/billing/can";
import {
  getBillingStatus,
  getDefaultLimitsForPlan,
  getEffectiveLimits,
  type BillingStatus,
  type PlanLimits,
} from "@/lib/billing/plan-catalog";

export type { PlanLimits };

export interface TenantFeatureFlags {
  customDomainsEnabled: boolean;
  embedFormEnabled: boolean;
  integrationsEnabled: boolean;
  walkInEnabled: boolean;
  bulkRemindersEnabled: boolean;
  customEmailServerEnabled: boolean;
  emailSendingEnabled: boolean;
}

export const DEFAULT_FEATURE_FLAGS: TenantFeatureFlags = {
  customDomainsEnabled: true,
  embedFormEnabled: true,
  integrationsEnabled: true,
  walkInEnabled: true,
  bulkRemindersEnabled: true,
  customEmailServerEnabled: true,
  emailSendingEnabled: true,
};

export function resolveFeatureFlags(raw: unknown): TenantFeatureFlags {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, any>) : {};
  return {
    customDomainsEnabled:
      obj.customDomainsEnabled !== undefined
        ? Boolean(obj.customDomainsEnabled)
        : DEFAULT_FEATURE_FLAGS.customDomainsEnabled,
    embedFormEnabled:
      obj.embedFormEnabled !== undefined
        ? Boolean(obj.embedFormEnabled)
        : DEFAULT_FEATURE_FLAGS.embedFormEnabled,
    integrationsEnabled:
      obj.integrationsEnabled !== undefined
        ? Boolean(obj.integrationsEnabled)
        : DEFAULT_FEATURE_FLAGS.integrationsEnabled,
    walkInEnabled:
      obj.walkInEnabled !== undefined ? Boolean(obj.walkInEnabled) : DEFAULT_FEATURE_FLAGS.walkInEnabled,
    bulkRemindersEnabled:
      obj.bulkRemindersEnabled !== undefined
        ? Boolean(obj.bulkRemindersEnabled)
        : DEFAULT_FEATURE_FLAGS.bulkRemindersEnabled,
    customEmailServerEnabled:
      obj.customEmailServerEnabled !== undefined
        ? Boolean(obj.customEmailServerEnabled)
        : DEFAULT_FEATURE_FLAGS.customEmailServerEnabled,
    emailSendingEnabled:
      obj.emailSendingEnabled !== undefined
        ? Boolean(obj.emailSendingEnabled)
        : DEFAULT_FEATURE_FLAGS.emailSendingEnabled,
  };
}

async function getActiveCoveredEventIds(tenantId: string): Promise<string[]> {
  if (!isBillingEnabled()) return [];
  try {
    const currentIso = nowIso();
    const rows = await db
      .select({ eventId: schema.orders.eventId })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.tenantId, tenantId),
          eq(schema.orders.kind, "EVENT"),
          inArray(schema.orders.status, ["PAID", "PAID_MANUAL"]),
          gt(schema.orders.validUntil, currentIso)
        )
      );
    return rows.map((r) => r.eventId).filter((id): id is string => Boolean(id));
  } catch {
    return [];
  }
}

/**
 * Resolves plan limits, billing status, and active grants for a tenant via `getEffectiveLimits` (§2.2, §3.1, §17.9).
 */
export async function getTenantPlanLimits(tenantId: string): Promise<{
  plan: string;
  planKey: string;
  limits: PlanLimits;
  featureFlags: TenantFeatureFlags;
  allowCustomDomains: boolean;
  billingStatus: BillingStatus;
  hasPaidSubscription: boolean;
  activeGrants: GrantableFeature[];
}> {
  const [t] = await db
    .select({
      id: schema.tenants.id,
      plan: schema.tenants.plan,
      planKey: schema.tenants.planKey,
      planLimits: schema.tenants.planLimits,
      planExpiresAt: schema.tenants.planExpiresAt,
      registrationSource: schema.tenants.registrationSource,
      featureFlags: schema.tenants.featureFlags,
      allowCustomDomains: schema.tenants.allowCustomDomains,
      maxCustomDomainsPerEvent: schema.tenants.maxCustomDomainsPerEvent,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!t) {
    return {
      plan: "INTERNAL",
      planKey: "INTERNAL",
      limits: getDefaultLimitsForPlan("INTERNAL"),
      featureFlags: DEFAULT_FEATURE_FLAGS,
      allowCustomDomains: true,
      billingStatus: "ACTIVE",
      hasPaidSubscription: true,
      activeGrants: [],
    };
  }

  const effectivePlanKey = (t.planKey || t.plan || "INTERNAL").toUpperCase();
  let catalogLimits: Partial<PlanLimits> | null = null;

  try {
    const [catalog] = await db
      .select()
      .from(schema.planCatalog)
      .where(eq(schema.planCatalog.key, effectivePlanKey))
      .limit(1);

    if (catalog) {
      catalogLimits = {
        maxOpenEvents: catalog.maxOpenEvents ?? Infinity,
        maxRegistrationsPerEvent: catalog.maxRegistrationsPerEvent ?? Infinity,
        maxCustomDomainsPerEvent: catalog.maxCustomDomainsPerEvent ?? Infinity,
        maxUsers: catalog.maxUsers ?? Infinity,
      };
    }
  } catch (err: any) {
    if (err?.code !== "42P01" && err?.cause?.code !== "42P01") {
      throw err;
    }
  }

  let configuredTierLimits: Record<string, Partial<PlanLimits>> | null = null;
  try {
    const [ps] = await db
      .select({ operationalDefaults: schema.platformSettings.operationalDefaults })
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, "default"))
      .limit(1);
    const ops = ps?.operationalDefaults as Record<string, any> | undefined;
    if (ops?.tierLimits && typeof ops.tierLimits === "object") {
      configuredTierLimits = ops.tierLimits;
    }
  } catch (err: any) {
    if (err?.code !== "42P01" && err?.cause?.code !== "42P01") {
      throw err;
    }
  }

  const [subRows, grantRows] = await Promise.all([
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
    safeDbQuery(
      db
        .select({ feature: schema.tenantFeatureGrants.feature })
        .from(schema.tenantFeatureGrants)
        .where(
          and(
            eq(schema.tenantFeatureGrants.tenantId, tenantId),
            isNull(schema.tenantFeatureGrants.revokedAt)
          )
        ),
      [] as Array<{ feature: string }>
    ),
  ]);

  const hasPaidSubscription = subRows.length > 0;
  const custom = (t.planLimits as Partial<PlanLimits>) || null;
  const featureFlags = resolveFeatureFlags(t.featureFlags);

  const tenantInput = {
    plan: t.plan,
    planLimits: custom,
    planExpiresAt: t.planExpiresAt,
    registrationSource: t.registrationSource,
    hasPaidSubscription,
    allowCustomDomains: t.allowCustomDomains,
    maxCustomDomainsPerEvent: t.maxCustomDomainsPerEvent,
  };

  const billingStatus = getBillingStatus(tenantInput, now());
  const limits = getEffectiveLimits(tenantInput, {
    catalogLimits,
    configuredTierLimits,
    customDomainsFeatureEnabled: featureFlags.customDomainsEnabled,
  });

  return {
    plan: t.plan,
    planKey: effectivePlanKey,
    limits,
    featureFlags,
    allowCustomDomains: t.allowCustomDomains !== false,
    billingStatus,
    hasPaidSubscription,
    activeGrants: grantRows
      .map((g) => g.feature)
      .filter((f): f is GrantableFeature => f === "WEBHOOK" || f === "EMBED"),
  };
}

/**
 * Checks whether tenant can open/create another OPEN event (§3.6, §17.9).
 * Excludes events currently covered by an active paid EVENT order (§2.6, §3.6).
 */
export async function checkOpenEventsLimit(
  tenantId: string,
  excludeEventId?: string
): Promise<{ allowed: boolean; current: number; max: number }> {
  const { limits } = await getTenantPlanLimits(tenantId);
  if (limits.maxOpenEvents === Infinity) {
    return { allowed: true, current: 0, max: Infinity };
  }

  const coveredEventIds = await getActiveCoveredEventIds(tenantId);
  if (excludeEventId && coveredEventIds.includes(excludeEventId)) {
    return { allowed: true, current: 0, max: limits.maxOpenEvents };
  }

  const conditions = [
    eq(schema.events.tenantId, tenantId),
    eq(schema.events.status, "OPEN"),
    sql`COALESCE((${schema.events.formConfig}->>'isSample')::boolean, false) = false`,
  ];

  if (excludeEventId) {
    conditions.push(not(eq(schema.events.id, excludeEventId)));
  }
  if (coveredEventIds.length > 0) {
    conditions.push(notInArray(schema.events.id, coveredEventIds));
  }

  const [countResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.events)
    .where(and(...conditions));

  const current = countResult?.count ?? 0;
  return {
    allowed: current < limits.maxOpenEvents,
    current,
    max: limits.maxOpenEvents,
  };
}

/**
 * Checks whether tenant can add another internal user (§3.6, §17.9).
 * Counts active users PLUS unexpired PENDING invites so invite-spam cannot bypass seat cap (§3.6).
 */
export async function checkUserLimit(
  tenantId: string
): Promise<{ allowed: boolean; current: number; max: number }> {
  const { limits } = await getTenantPlanLimits(tenantId);
  if (limits.maxUsers === Infinity) {
    return { allowed: true, current: 0, max: Infinity };
  }

  const currentIso = nowIso();
  const [countResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.tenantId, tenantId),
        or(
          eq(schema.users.isActive, true),
          and(
            eq(schema.users.inviteState, "PENDING"),
            or(
              isNull(schema.users.inviteExpiresAt),
              gt(schema.users.inviteExpiresAt, currentIso)
            )
          )
        )
      )
    );

  const current = countResult?.count ?? 0;
  return {
    allowed: current < limits.maxUsers,
    current,
    max: limits.maxUsers,
  };
}

/**
 * Checks whether an event can add another custom domain (§3.5, §3.6, §17.9).
 */
export async function checkCustomDomainLimit(
  tenantId: string,
  eventId: string
): Promise<{ allowed: boolean; current: number; max: number; code?: string; statusCode?: number }> {
  const ctx = await loadCanContext(tenantId, eventId);
  const [countResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.eventDomains)
    .where(
      and(
        eq(schema.eventDomains.tenantId, tenantId),
        eq(schema.eventDomains.eventId, eventId),
        not(eq(schema.eventDomains.status, "DISABLED"))
      )
    );

  const current = countResult?.count ?? 0;
  const decision = can(ctx.tenant, ctx.event, "manage_domain", {
    configuredTierLimits: ctx.configuredTierLimits,
    catalogLimits: ctx.catalogLimits,
    activeGrants: ctx.activeGrants,
    usage: { eventDomainsCount: current },
  });

  return {
    allowed: decision.allowed,
    current,
    max: decision.effectiveLimits.maxCustomDomainsPerEvent,
    code: decision.code,
    statusCode: decision.statusCode,
  };
}

/**
 * Computes effective event registration capacity synchronously from resolved plan & limits (§17.9).
 */
export function computeEffectiveEventCapacity(
  plan: string,
  planLimits: Partial<PlanLimits> | null | undefined,
  eventCapacity: number | null
): number | null {
  const resolved = getEffectiveLimits(
    { plan, planLimits: planLimits || null, registrationSource: "MANUAL" },
    { billingEnabled: false }
  );
  const maxRegistrationsPerEvent = resolved.maxRegistrationsPerEvent;

  if (maxRegistrationsPerEvent === Infinity) {
    return eventCapacity;
  }
  if (eventCapacity === null) {
    return maxRegistrationsPerEvent;
  }
  return Math.min(eventCapacity, maxRegistrationsPerEvent);
}

/**
 * Calculates effective event registration capacity using live billing status + active EVENT order coverage (§2.6, §3.1, §17.9).
 */
export async function getEffectiveEventCapacity(
  tenantId: string,
  eventCapacity: number | null,
  eventId?: string | null
): Promise<number | null> {
  const ctx = await loadCanContext(tenantId, eventId || null);
  const decision = can(
    ctx.tenant,
    {
      ...(ctx.event || { id: eventId || "event-preview" }),
      capacity: eventCapacity,
    },
    "add_registration",
    {
      configuredTierLimits: ctx.configuredTierLimits,
      catalogLimits: ctx.catalogLimits,
      activeGrants: ctx.activeGrants,
    }
  );
  return decision.eventCapacity;
}

/**
 * Summarizes tenant plan limits & current usage for Admin UI (§17.9, B2-07).
 */
export async function getTenantPlanUsageSummary(tenantId: string) {
  const { plan, limits, billingStatus } = await getTenantPlanLimits(tenantId);
  const coveredEventIds = await getActiveCoveredEventIds(tenantId);
  const currentIso = nowIso();

  const eventConds = [
    eq(schema.events.tenantId, tenantId),
    eq(schema.events.status, "OPEN"),
    sql`COALESCE((${schema.events.formConfig}->>'isSample')::boolean, false) = false`,
  ];
  if (coveredEventIds.length > 0) {
    eventConds.push(notInArray(schema.events.id, coveredEventIds));
  }

  const [eventRow, userRow] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.events)
      .where(and(...eventConds)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.tenantId, tenantId),
          or(
            eq(schema.users.isActive, true),
            and(
              eq(schema.users.inviteState, "PENDING"),
              or(
                isNull(schema.users.inviteExpiresAt),
                gt(schema.users.inviteExpiresAt, currentIso)
              )
            )
          )
        )
      ),
  ]);

  return {
    plan,
    billingStatus,
    limits: {
      maxOpenEvents: Number.isFinite(limits.maxOpenEvents) ? limits.maxOpenEvents : null,
      maxRegistrationsPerEvent: Number.isFinite(limits.maxRegistrationsPerEvent)
        ? limits.maxRegistrationsPerEvent
        : null,
      maxCustomDomainsPerEvent: Number.isFinite(limits.maxCustomDomainsPerEvent)
        ? limits.maxCustomDomainsPerEvent
        : null,
      maxUsers: Number.isFinite(limits.maxUsers) ? limits.maxUsers : null,
    },
    usage: {
      openEvents: eventRow[0]?.count ?? 0,
      activeUsers: userRow[0]?.count ?? 0,
    },
  };
}
