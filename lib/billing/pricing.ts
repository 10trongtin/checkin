import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { parseBillingDate } from "./clock";
import {
  getEffectiveLimits,
  planDisplayName,
  type PlanLimits,
  type TierLimitKey,
} from "./plan-catalog";
import { getSystemSettings } from "@/lib/super/system-settings";

export interface PublicPricingPlanItem {
  name: string;
  monthlyVnd: number;
  yearlyVnd: number;
  yearlySavingsVnd: number;
  perEventVnd: number;
  maxOpenEvents: number;
  maxRegsPerEvent: number;
  maxAccounts: number;
  maxCustomDomains: number;
  popular: boolean;
  hideBranding: boolean;
  features: {
    customDomain: boolean;
    dataPush: boolean;
    websiteForm: boolean;
  };
}

export interface PublicTierSummary {
  name: string;
  maxOpenEvents: number;
  maxRegsPerEvent: number;
  maxAccounts: number;
  maxCustomDomains: number;
}

export interface PublicEventTierItem {
  tier: "SINGLE";
  displayName: string;
  priceVnd: number;
  guestCap: number;
}

export interface PublicPricingResponse {
  plans: PublicPricingPlanItem[];
  trialDays: number;
  trial: PublicTierSummary;
  free: PublicTierSummary;
  enterprise: {
    name: string;
    contactEmail: string | null;
    contactPhone: string | null;
  };
  eventTier: PublicEventTierItem | null;
}

function toSummary(name: string, limits: PlanLimits): PublicTierSummary {
  return {
    name,
    maxOpenEvents: limits.maxOpenEvents,
    maxRegsPerEvent: limits.maxRegistrationsPerEvent,
    maxAccounts: limits.maxUsers,
    maxCustomDomains: limits.maxCustomDomainsPerEvent,
  };
}

/**
 * Loads public pricing catalog dynamically from DB (`plan_prices`, `event_tier_prices`, `platform_settings`)
 * and `getEffectiveLimits` (§2.1, §2.2, §2.6, §5.2, Appendix E.1).
 * Never exposes system plan codes (STANDARD/PREMIUM/CUSTOM/INTERNAL) and never hard-codes prices or trialDays.
 */
export async function getPublicPricingData(): Promise<PublicPricingResponse> {
  const [priceRows, eventTierRows, sysSettings] = await Promise.all([
    db.select().from(schema.planPrices).where(eq(schema.planPrices.isActive, true)),
    db
      .select()
      .from(schema.eventTierPrices)
      .where(eq(schema.eventTierPrices.tier, "SINGLE"))
      .limit(1),
    getSystemSettings(),
  ]);

  const rawOps = sysSettings.operational as unknown as Record<string, any>;
  const trialDays = Math.min(30, Math.max(1, Number(sysSettings.operational.trialDays) || 14));
  const configuredTierLimits =
    rawOps?.tierLimits && typeof rawOps.tierLimits === "object"
      ? (rawOps.tierLimits as Partial<Record<TierLimitKey, Partial<PlanLimits>>>)
      : null;

  // Determine TRIAL limits without relying on a dummy expiry date offset
  const trialLimits = {
    ...getEffectiveLimits(
      { plan: "STANDARD", registrationSource: "MANUAL" },
      { billingEnabled: false }
    ),
    ...getTrialFreeOverride(configuredTierLimits, "TRIAL"),
  };
  const freeLimits = getTrialFreeOverride(configuredTierLimits, "FREE");

  const priceMap = new Map<string, number>();
  for (const row of priceRows) {
    priceMap.set(`${row.plan}:${row.cycle}`, row.priceVnd);
  }

  const standardLimits = getEffectiveLimits(
    { plan: "STANDARD", registrationSource: "MANUAL" },
    { billingEnabled: false, configuredTierLimits }
  );
  const premiumLimits = getEffectiveLimits(
    { plan: "PREMIUM", registrationSource: "MANUAL" },
    { billingEnabled: false, configuredTierLimits }
  );

  const plans: PublicPricingPlanItem[] = [];

  const standardMonthly = priceMap.get("STANDARD:MONTHLY");
  const standardYearly = priceMap.get("STANDARD:YEARLY");
  if (standardMonthly !== undefined || standardYearly !== undefined) {
    const monthlyVnd = standardMonthly ?? Math.round((standardYearly ?? 0) / 10);
    const yearlyVnd = standardYearly ?? monthlyVnd * 10;
    plans.push({
      name: planDisplayName("STANDARD"),
      monthlyVnd,
      yearlyVnd,
      yearlySavingsVnd: Math.max(0, monthlyVnd * 12 - yearlyVnd),
      perEventVnd: standardLimits.maxOpenEvents > 0 ? Math.round(monthlyVnd / standardLimits.maxOpenEvents) : monthlyVnd,
      maxOpenEvents: standardLimits.maxOpenEvents,
      maxRegsPerEvent: standardLimits.maxRegistrationsPerEvent,
      maxAccounts: standardLimits.maxUsers,
      maxCustomDomains: standardLimits.maxCustomDomainsPerEvent,
      popular: false,
      hideBranding: true,
      features: {
        customDomain: standardLimits.maxCustomDomainsPerEvent > 0,
        dataPush: false,
        websiteForm: false,
      },
    });
  }

  const premiumMonthly = priceMap.get("PREMIUM:MONTHLY");
  const premiumYearly = priceMap.get("PREMIUM:YEARLY");
  if (premiumMonthly !== undefined || premiumYearly !== undefined) {
    const monthlyVnd = premiumMonthly ?? Math.round((premiumYearly ?? 0) / 10);
    const yearlyVnd = premiumYearly ?? monthlyVnd * 10;
    plans.push({
      name: planDisplayName("PREMIUM"),
      monthlyVnd,
      yearlyVnd,
      yearlySavingsVnd: Math.max(0, monthlyVnd * 12 - yearlyVnd),
      perEventVnd: premiumLimits.maxOpenEvents > 0 ? Math.round(monthlyVnd / premiumLimits.maxOpenEvents) : monthlyVnd,
      maxOpenEvents: premiumLimits.maxOpenEvents,
      maxRegsPerEvent: premiumLimits.maxRegistrationsPerEvent,
      maxAccounts: premiumLimits.maxUsers,
      maxCustomDomains: premiumLimits.maxCustomDomainsPerEvent,
      popular: true,
      hideBranding: true,
      features: {
        customDomain: premiumLimits.maxCustomDomainsPerEvent > 0,
        dataPush: true,
        websiteForm: true,
      },
    });
  }

  const singleRow = eventTierRows[0];
  const eventTier: PublicEventTierItem | null =
    singleRow && singleRow.isActive
      ? {
          tier: "SINGLE",
          displayName: singleRow.displayName,
          priceVnd: singleRow.priceVnd,
          guestCap: singleRow.guestCap,
        }
      : null;

  const contactEmail = process.env.SALES_CONTACT_EMAIL?.trim() || null;
  const contactPhone = process.env.SALES_CONTACT_PHONE?.trim() || null;

  return {
    plans,
    trialDays,
    trial: toSummary(planDisplayName("TRIAL"), trialLimits),
    free: toSummary(planDisplayName("FREE"), freeLimits),
    enterprise: {
      name: planDisplayName("CUSTOM"),
      contactEmail,
      contactPhone,
    },
    eventTier,
  };
}

function getTrialFreeOverride(
  configuredTierLimits: Partial<Record<TierLimitKey, Partial<PlanLimits>>> | null,
  status: "TRIAL" | "FREE"
): PlanLimits {
  // Use far future/past relative to fixed epoch to resolve TRIAL vs FREE via getEffectiveLimits directly
  const anchor = parseBillingDate("2026-01-02T00:00:00.000Z") ?? undefined;
  const expires = status === "TRIAL" ? "2026-12-31T00:00:00.000Z" : "2025-01-01T00:00:00.000Z";
  return getEffectiveLimits(
    {
      plan: "STANDARD",
      registrationSource: "TRIAL",
      hasPaidSubscription: false,
      planExpiresAt: expires,
    },
    {
      billingEnabled: true,
      currentNow: anchor,
      configuredTierLimits,
    }
  );
}
