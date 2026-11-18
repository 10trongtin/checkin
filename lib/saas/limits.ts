import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, sql, not } from "drizzle-orm";

export interface PlanLimits {
  maxOpenEvents: number;
  maxRegistrationsPerEvent: number;
  maxCustomDomainsPerEvent: number;
  maxUsers: number;
}

export interface TenantFeatureFlags {
  customDomainsEnabled: boolean;
  embedFormEnabled: boolean;
  integrationsEnabled: boolean;
  walkInEnabled: boolean;
  bulkRemindersEnabled: boolean;
  customEmailServerEnabled: boolean;
}

export const DEFAULT_FEATURE_FLAGS: TenantFeatureFlags = {
  customDomainsEnabled: true,
  embedFormEnabled: true,
  integrationsEnabled: true,
  walkInEnabled: true,
  bulkRemindersEnabled: true,
  customEmailServerEnabled: true,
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
  };
}

export const DEFAULT_PLAN_LIMITS: Record<string, PlanLimits> = {
  INTERNAL: {
    maxOpenEvents: Infinity,
    maxRegistrationsPerEvent: Infinity,
    maxCustomDomainsPerEvent: 1,
    maxUsers: Infinity,
  },
  STANDARD: {
    maxOpenEvents: 5,
    maxRegistrationsPerEvent: 2000,
    maxCustomDomainsPerEvent: 0,
    maxUsers: 10,
  },
  PREMIUM: {
    maxOpenEvents: 20,
    maxRegistrationsPerEvent: 10000,
    maxCustomDomainsPerEvent: 2,
    maxUsers: 50,
  },
  CUSTOM: {
    maxOpenEvents: 50,
    maxRegistrationsPerEvent: 50000,
    maxCustomDomainsPerEvent: 5,
    maxUsers: 100,
  },
};

/**
 * Resolves plan limits for a tenant, combining plan_catalog + defaults + custom overrides (§17.9, §10.8).
 */
export async function getTenantPlanLimits(
  tenantId: string
): Promise<{ plan: string; planKey: string; limits: PlanLimits; featureFlags: TenantFeatureFlags }> {
  const [t] = await db
    .select({
      id: schema.tenants.id,
      plan: schema.tenants.plan,
      planKey: schema.tenants.planKey,
      planLimits: schema.tenants.planLimits,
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
      limits: DEFAULT_PLAN_LIMITS.INTERNAL,
      featureFlags: DEFAULT_FEATURE_FLAGS,
    };
  }

  const effectivePlanKey = (t.planKey || t.plan || "INTERNAL").toUpperCase();
  let baseLimits: PlanLimits = DEFAULT_PLAN_LIMITS[t.plan] || DEFAULT_PLAN_LIMITS.INTERNAL;

  try {
    const [catalog] = await db
      .select()
      .from(schema.planCatalog)
      .where(eq(schema.planCatalog.key, effectivePlanKey))
      .limit(1);

    if (catalog) {
      baseLimits = {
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

  const custom = (t.planLimits as Partial<PlanLimits>) || {};
  const featureFlags = resolveFeatureFlags(t.featureFlags);

  let resolvedMaxCustomDomains =
    t.maxCustomDomainsPerEvent !== null && t.maxCustomDomainsPerEvent !== undefined
      ? t.maxCustomDomainsPerEvent
      : custom.maxCustomDomainsPerEvent !== undefined && custom.maxCustomDomainsPerEvent !== null
        ? custom.maxCustomDomainsPerEvent
        : baseLimits.maxCustomDomainsPerEvent;

  if (t.allowCustomDomains === false || featureFlags.customDomainsEnabled === false) {
    resolvedMaxCustomDomains = 0;
  }

  return {
    plan: t.plan,
    planKey: effectivePlanKey,
    limits: {
      maxOpenEvents:
        custom.maxOpenEvents !== undefined && custom.maxOpenEvents !== null
          ? custom.maxOpenEvents
          : baseLimits.maxOpenEvents,
      maxRegistrationsPerEvent:
        custom.maxRegistrationsPerEvent !== undefined && custom.maxRegistrationsPerEvent !== null
          ? custom.maxRegistrationsPerEvent
          : baseLimits.maxRegistrationsPerEvent,
      maxCustomDomainsPerEvent: resolvedMaxCustomDomains,
      maxUsers:
        custom.maxUsers !== undefined && custom.maxUsers !== null ? custom.maxUsers : baseLimits.maxUsers,
    },
    featureFlags,
  };
}

/**
 * Checks whether tenant can open/create another OPEN event (§17.9).
 * Returns { allowed: boolean, current: number, max: number }.
 */
export async function checkOpenEventsLimit(
  tenantId: string,
  excludeEventId?: string
): Promise<{ allowed: boolean; current: number; max: number }> {
  const { limits } = await getTenantPlanLimits(tenantId);
  if (limits.maxOpenEvents === Infinity) {
    return { allowed: true, current: 0, max: Infinity };
  }

  const conditions = [
    eq(schema.events.tenantId, tenantId),
    eq(schema.events.status, "OPEN"),
    sql`COALESCE((${schema.events.formConfig}->>'isSample')::boolean, false) = false`,
  ];

  if (excludeEventId) {
    conditions.push(not(eq(schema.events.id, excludeEventId)));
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
 * Checks whether tenant can add another active internal user (§17.9).
 */
export async function checkUserLimit(
  tenantId: string
): Promise<{ allowed: boolean; current: number; max: number }> {
  const { limits } = await getTenantPlanLimits(tenantId);
  if (limits.maxUsers === Infinity) {
    return { allowed: true, current: 0, max: Infinity };
  }

  const [countResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.isActive, true)));

  const current = countResult?.count ?? 0;
  return {
    allowed: current < limits.maxUsers,
    current,
    max: limits.maxUsers,
  };
}

/**
 * Checks whether an event can add another custom domain (§17.9).
 */
export async function checkCustomDomainLimit(
  tenantId: string,
  eventId: string
): Promise<{ allowed: boolean; current: number; max: number }> {
  const { limits } = await getTenantPlanLimits(tenantId);
  if (limits.maxCustomDomainsPerEvent === Infinity) {
    return { allowed: true, current: 0, max: Infinity };
  }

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
  return {
    allowed: current < limits.maxCustomDomainsPerEvent,
    current,
    max: limits.maxCustomDomainsPerEvent,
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
  const baseLimits = DEFAULT_PLAN_LIMITS[plan] || DEFAULT_PLAN_LIMITS.INTERNAL;
  const maxRegistrationsPerEvent =
    planLimits?.maxRegistrationsPerEvent !== undefined
      ? planLimits.maxRegistrationsPerEvent
      : baseLimits.maxRegistrationsPerEvent;

  if (maxRegistrationsPerEvent === Infinity) {
    return eventCapacity;
  }
  if (eventCapacity === null) {
    return maxRegistrationsPerEvent;
  }
  return Math.min(eventCapacity, maxRegistrationsPerEvent);
}

/**
 * Calculates effective event registration capacity based on event configuration and plan limit (§17.9).
 */
export async function getEffectiveEventCapacity(
  tenantId: string,
  eventCapacity: number | null
): Promise<number | null> {
  const { plan, limits } = await getTenantPlanLimits(tenantId);
  return computeEffectiveEventCapacity(plan, limits, eventCapacity);
}

/**
 * Summarizes tenant plan limits & current usage for Admin UI (§17.9).
 */
export async function getTenantPlanUsageSummary(tenantId: string) {
  const { plan, limits } = await getTenantPlanLimits(tenantId);

  const [eventRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.events)
    .where(
      and(
        eq(schema.events.tenantId, tenantId),
        eq(schema.events.status, "OPEN"),
        sql`COALESCE((${schema.events.formConfig}->>'isSample')::boolean, false) = false`
      )
    );

  const [userRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.isActive, true)));

  return {
    plan,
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
      openEvents: eventRow?.count ?? 0,
      activeUsers: userRow?.count ?? 0,
    },
  };
}
