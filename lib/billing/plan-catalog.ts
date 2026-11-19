import { addDays, now, parseBillingDate } from "./clock";
import { isBillingEnabled } from "./config";

export interface PlanLimits {
  maxOpenEvents: number;
  maxRegistrationsPerEvent: number;
  maxCustomDomainsPerEvent: number;
  maxUsers: number;
}

export type PlanCode = "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
export type BillingStatus = "TRIAL" | "FREE" | "ACTIVE" | "GRACE";
export type TierLimitKey = "TRIAL" | "FREE" | "STANDARD" | "PREMIUM";

export const GRACE_PERIOD_DAYS = 7;

/**
 * Initial seed defaults (§2.2 v2). Super Admin can override tier limits in platform_settings;
 * only `getEffectiveLimits` may read these defaults (§13.2 static scan rule).
 */
const SEED_TRIAL_LIMITS: PlanLimits = {
  maxOpenEvents: 1,
  maxRegistrationsPerEvent: 30,
  maxCustomDomainsPerEvent: 1,
  maxUsers: 3,
};

const SEED_FREE_LIMITS: PlanLimits = {
  maxOpenEvents: 1,
  maxRegistrationsPerEvent: 30,
  maxCustomDomainsPerEvent: 0,
  maxUsers: 3,
};

const SEED_PLAN_LIMITS: Record<PlanCode, PlanLimits> = {
  INTERNAL: {
    maxOpenEvents: Infinity,
    maxRegistrationsPerEvent: Infinity,
    maxCustomDomainsPerEvent: 1,
    maxUsers: Infinity,
  },
  STANDARD: {
    maxOpenEvents: 5,
    maxRegistrationsPerEvent: 500,
    maxCustomDomainsPerEvent: 0,
    maxUsers: 10,
  },
  PREMIUM: {
    maxOpenEvents: 20,
    maxRegistrationsPerEvent: 5000,
    maxCustomDomainsPerEvent: 2,
    maxUsers: 50,
  },
  // §2.2 & DECISIONS-LOG: safety fallback to PREMIUM limits when CUSTOM has no planLimits set
  CUSTOM: {
    maxOpenEvents: 20,
    maxRegistrationsPerEvent: 5000,
    maxCustomDomainsPerEvent: 2,
    maxUsers: 50,
  },
};

const PLAN_DISPLAY_NAMES: Record<string, string> = {
  TRIAL: "Dùng thử",
  FREE: "Miễn phí",
  STANDARD: "Cơ bản",
  PREMIUM: "Nâng cao",
  CUSTOM: "Doanh nghiệp",
  INTERNAL: "Nội bộ",
  SINGLE: "Lẻ 1 sự kiện",
  EVENT: "Lẻ 1 sự kiện",
};

/**
 * Single source of truth mapping system plan/status/tier codes to buyer-facing Vietnamese labels (§2.1).
 */
export function planDisplayName(code: string | null | undefined): string {
  if (!code) return "Cơ bản";
  const normalized = String(code).toUpperCase();
  return PLAN_DISPLAY_NAMES[normalized] || "Cơ bản";
}

export interface BillingTenantInput {
  plan?: string | null;
  planLimits?: Partial<PlanLimits> | null;
  planExpiresAt?: string | Date | null;
  registrationSource?: string | null;
  hasPaidSubscription?: boolean;
  allowCustomDomains?: boolean | null;
  maxCustomDomainsPerEvent?: number | null;
}

export function isSelfServeTenant(tenant: BillingTenantInput): boolean {
  const plan = String(tenant.plan || "INTERNAL").toUpperCase();
  if (plan === "INTERNAL") return false;
  const source = String(tenant.registrationSource || "MANUAL").toUpperCase();
  return (
    source === "TRIAL" ||
    source === "SELF" ||
    source === "SELF_SERVE" ||
    Boolean(tenant.hasPaidSubscription)
  );
}

/**
 * Computes billing lifecycle status at request time without relying on cron (§3.1 v2).
 * Never returns LOCKED (removed in v2).
 */
export function getBillingStatus(
  tenant: BillingTenantInput,
  currentNow: Date = now()
): BillingStatus {
  // Phase 1 MANUAL / INTERNAL tenants remain ACTIVE under manual arrangement and never show TRIAL badge (§2.6, §3.1, M9)
  if (!isSelfServeTenant(tenant) && !tenant.hasPaidSubscription) {
    return "ACTIVE";
  }

  const hasPaid = Boolean(tenant.hasPaidSubscription);
  const expiresAt = parseBillingDate(tenant.planExpiresAt);

  if (!hasPaid) {
    if (expiresAt && currentNow.getTime() < expiresAt.getTime()) {
      return "TRIAL";
    }
    return "FREE";
  }

  if (expiresAt && currentNow.getTime() <= expiresAt.getTime()) {
    return "ACTIVE";
  }
  if (expiresAt && currentNow.getTime() <= addDays(expiresAt, GRACE_PERIOD_DAYS).getTime()) {
    return "GRACE";
  }
  return "FREE";
}

function mergeLimits(base: PlanLimits, override?: Partial<PlanLimits> | null): PlanLimits {
  if (!override) return { ...base };
  return {
    maxOpenEvents:
      override.maxOpenEvents !== undefined && override.maxOpenEvents !== null
        ? override.maxOpenEvents
        : base.maxOpenEvents,
    maxRegistrationsPerEvent:
      override.maxRegistrationsPerEvent !== undefined && override.maxRegistrationsPerEvent !== null
        ? override.maxRegistrationsPerEvent
        : base.maxRegistrationsPerEvent,
    maxCustomDomainsPerEvent:
      override.maxCustomDomainsPerEvent !== undefined && override.maxCustomDomainsPerEvent !== null
        ? override.maxCustomDomainsPerEvent
        : base.maxCustomDomainsPerEvent,
    maxUsers:
      override.maxUsers !== undefined && override.maxUsers !== null
        ? override.maxUsers
        : base.maxUsers,
  };
}

export interface GetEffectiveLimitsOptions {
  billingEnabled?: boolean;
  currentNow?: Date;
  configuredTierLimits?: Partial<Record<TierLimitKey, Partial<PlanLimits>>> | null;
  catalogLimits?: Partial<PlanLimits> | null;
  customDomainsFeatureEnabled?: boolean;
}

/**
 * Single source of truth for resolving effective tenant limits (§2.2 v2).
 * Precedence:
 * 1. `tenants.planLimits` (Super Admin per-tenant override)
 * 2. TRIAL limits (when billing enabled, self-serve, and status === TRIAL)
 * 3. FREE limits (when billing enabled, self-serve, and status === FREE)
 * 4. Plan defaults (configured tier limits / catalog / seeded plan defaults; CUSTOM -> PREMIUM fallback)
 */
export function getEffectiveLimits(
  tenant: BillingTenantInput,
  options: GetEffectiveLimitsOptions = {}
): PlanLimits {
  const billingEnabled = options.billingEnabled ?? isBillingEnabled();
  const currentNow = options.currentNow ?? now();
  const planUpper = String(tenant.plan || "INTERNAL").toUpperCase();
  const planCode: PlanCode =
    planUpper === "STANDARD" || planUpper === "PREMIUM" || planUpper === "CUSTOM" || planUpper === "INTERNAL"
      ? planUpper
      : "INTERNAL";

  let base: PlanLimits = SEED_PLAN_LIMITS[planCode];
  // Legacy Phase 1 `plan_catalog` only acts as fallback for Phase 1 (!billingEnabled) or INTERNAL tenants,
  // so stale rows (e.g., 2000/10000) never overwrite v2 SaaS limits or Super Admin `configuredTierLimits`.
  if (options.catalogLimits && (!billingEnabled || planCode === "INTERNAL")) {
    base = mergeLimits(base, options.catalogLimits);
  }
  if (planCode === "STANDARD" && options.configuredTierLimits?.STANDARD) {
    base = mergeLimits(base, options.configuredTierLimits.STANDARD);
  } else if (planCode === "PREMIUM" && options.configuredTierLimits?.PREMIUM) {
    base = mergeLimits(base, options.configuredTierLimits.PREMIUM);
  }

  if (billingEnabled && isSelfServeTenant(tenant)) {
    const status = getBillingStatus(tenant, currentNow);
    if (status === "TRIAL") {
      base = mergeLimits(SEED_TRIAL_LIMITS, options.configuredTierLimits?.TRIAL);
    } else if (status === "FREE") {
      base = mergeLimits(SEED_FREE_LIMITS, options.configuredTierLimits?.FREE);
    }
  }

  const resolved = mergeLimits(base, tenant.planLimits);

  if (
    tenant.maxCustomDomainsPerEvent !== undefined &&
    tenant.maxCustomDomainsPerEvent !== null &&
    tenant.planLimits?.maxCustomDomainsPerEvent == null
  ) {
    resolved.maxCustomDomainsPerEvent = tenant.maxCustomDomainsPerEvent;
  }
  if (tenant.allowCustomDomains === false || options.customDomainsFeatureEnabled === false) {
    resolved.maxCustomDomainsPerEvent = 0;
  }

  return resolved;
}

/**
 * Returns seeded default limits for a given plan key via `getEffectiveLimits` (keeps single source of truth).
 */
export function getDefaultLimitsForPlan(plan: string): PlanLimits {
  return getEffectiveLimits({ plan, registrationSource: "MANUAL" }, { billingEnabled: false });
}
