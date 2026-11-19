import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isBillingEnabled } from "@/lib/billing/config";
import { addDays, now, resetBillingClock, setBillingClock } from "@/lib/billing/clock";
import {
  getBillingStatus,
  getDefaultLimitsForPlan,
  getEffectiveLimits,
  isSelfServeTenant,
  planDisplayName,
} from "@/lib/billing/plan-catalog";

const ORIGINAL_BILLING_ENABLED = process.env.BILLING_ENABLED;

afterEach(() => {
  resetBillingClock();
  if (ORIGINAL_BILLING_ENABLED === undefined) {
    delete process.env.BILLING_ENABLED;
  } else {
    process.env.BILLING_ENABLED = ORIGINAL_BILLING_ENABLED;
  }
});

describe("Gói a — Nền billing (P2-17 + v2 lifecycle + static scans)", () => {
  it("BILLING_ENABLED defaults to false and toggles cleanly", () => {
    delete process.env.BILLING_ENABLED;
    expect(isBillingEnabled()).toBe(false);

    process.env.BILLING_ENABLED = "true";
    expect(isBillingEnabled()).toBe(true);
  });

  it("now() fake clock controls time deterministically", () => {
    const fixed = new Date("2026-11-18T10:00:00.000Z");
    setBillingClock(() => fixed);
    expect(now().toISOString()).toBe("2026-11-18T10:00:00.000Z");
    expect(addDays(now(), 7).toISOString()).toBe("2026-11-25T10:00:00.000Z");
  });

  it("getBillingStatus implements v2 lifecycle (TRIAL -> FREE, ACTIVE -> GRACE 7d -> FREE, no LOCKED)", () => {
    const t0 = new Date("2026-11-01T00:00:00.000Z");
    setBillingClock(() => t0);

    // Unpaid trial within expiry -> TRIAL
    expect(
      getBillingStatus({
        plan: "STANDARD",
        registrationSource: "TRIAL",
        hasPaidSubscription: false,
        planExpiresAt: "2026-11-15T00:00:00.000Z",
      })
    ).toBe("TRIAL");

    // Unpaid trial past expiry -> FREE directly (no GRACE)
    setBillingClock(() => new Date("2026-11-15T00:00:01.000Z"));
    expect(
      getBillingStatus({
        plan: "STANDARD",
        registrationSource: "TRIAL",
        hasPaidSubscription: false,
        planExpiresAt: "2026-11-15T00:00:00.000Z",
      })
    ).toBe("FREE");

    // Paid subscription within expiry -> ACTIVE
    setBillingClock(() => new Date("2026-11-10T00:00:00.000Z"));
    expect(
      getBillingStatus({
        plan: "PREMIUM",
        registrationSource: "SELF",
        hasPaidSubscription: true,
        planExpiresAt: "2026-11-15T00:00:00.000Z",
      })
    ).toBe("ACTIVE");

    // Paid subscription within 7 days after expiry -> GRACE
    setBillingClock(() => new Date("2026-11-20T00:00:00.000Z"));
    expect(
      getBillingStatus({
        plan: "PREMIUM",
        registrationSource: "SELF",
        hasPaidSubscription: true,
        planExpiresAt: "2026-11-15T00:00:00.000Z",
      })
    ).toBe("GRACE");

    // Paid subscription past 7 days grace -> FREE
    setBillingClock(() => new Date("2026-11-22T00:00:01.000Z"));
    expect(
      getBillingStatus({
        plan: "PREMIUM",
        registrationSource: "SELF",
        hasPaidSubscription: true,
        planExpiresAt: "2026-11-15T00:00:00.000Z",
      })
    ).toBe("FREE");
  });

  it("getEffectiveLimits enforces v2 priority, 500/5000 limits, CUSTOM->PREMIUM fallback, and MANUAL isolation", () => {
    setBillingClock(() => new Date("2026-11-10T00:00:00.000Z"));

    // Standard & Premium defaults (v2 §2.2)
    expect(getDefaultLimitsForPlan("STANDARD")).toEqual({
      maxOpenEvents: 5,
      maxRegistrationsPerEvent: 500,
      maxCustomDomainsPerEvent: 0,
      maxUsers: 10,
    });
    expect(getDefaultLimitsForPlan("PREMIUM")).toEqual({
      maxOpenEvents: 20,
      maxRegistrationsPerEvent: 5000,
      maxCustomDomainsPerEvent: 2,
      maxUsers: 50,
    });

    // CUSTOM without planLimits falls back to PREMIUM safely
    expect(getDefaultLimitsForPlan("CUSTOM")).toEqual(getDefaultLimitsForPlan("PREMIUM"));

    // BILLING_ENABLED=true: TRIAL vs FREE vs GRACE vs planLimits override
    const trialTenant = {
      plan: "STANDARD",
      registrationSource: "TRIAL",
      hasPaidSubscription: false,
      planExpiresAt: "2026-11-15T00:00:00.000Z",
    };
    expect(getEffectiveLimits(trialTenant, { billingEnabled: true })).toEqual({
      maxOpenEvents: 1,
      maxRegistrationsPerEvent: 30,
      maxCustomDomainsPerEvent: 1,
      maxUsers: 3,
    });

    // Expired trial -> FREE (0 custom domains)
    expect(
      getEffectiveLimits(
        { ...trialTenant, planExpiresAt: "2026-11-05T00:00:00.000Z" },
        { billingEnabled: true }
      )
    ).toEqual({
      maxOpenEvents: 1,
      maxRegistrationsPerEvent: 30,
      maxCustomDomainsPerEvent: 0,
      maxUsers: 3,
    });

    // GRACE keeps paid plan limits
    expect(
      getEffectiveLimits(
        {
          plan: "PREMIUM",
          registrationSource: "SELF",
          hasPaidSubscription: true,
          planExpiresAt: "2026-11-08T00:00:00.000Z",
        },
        { billingEnabled: true }
      )
    ).toEqual({
      maxOpenEvents: 20,
      maxRegistrationsPerEvent: 5000,
      maxCustomDomainsPerEvent: 2,
      maxUsers: 50,
    });

    // tenants.planLimits overrides everything
    expect(
      getEffectiveLimits(
        {
          ...trialTenant,
          planLimits: { maxRegistrationsPerEvent: 120 },
        },
        { billingEnabled: true }
      ).maxRegistrationsPerEvent
    ).toBe(120);

    // Super Admin configuredTierLimits overrides seed FREE cap immediately
    expect(
      getEffectiveLimits(
        { ...trialTenant, planExpiresAt: "2026-11-05T00:00:00.000Z" },
        {
          billingEnabled: true,
          configuredTierLimits: { FREE: { maxRegistrationsPerEvent: 50 } },
        }
      ).maxRegistrationsPerEvent
    ).toBe(50);

    // MANUAL & INTERNAL Phase 1 tenants stay ACTIVE (never TRIAL) and keep plan limits even when billing is enabled
    expect(
      isSelfServeTenant({ plan: "STANDARD", registrationSource: "MANUAL", hasPaidSubscription: false })
    ).toBe(false);
    expect(
      getBillingStatus({
        plan: "INTERNAL",
        registrationSource: "MANUAL",
        hasPaidSubscription: false,
        planExpiresAt: "2026-11-25T00:00:00.000Z",
      })
    ).toBe("ACTIVE");
    expect(
      getEffectiveLimits(
        { plan: "STANDARD", registrationSource: "MANUAL", hasPaidSubscription: false },
        { billingEnabled: true }
      )
    ).toEqual(getDefaultLimitsForPlan("STANDARD"));

    // Legacy Phase 1 catalogLimits (2000/10000) MUST NOT override v2 SaaS limits or Super Admin configuredTierLimits when billingEnabled=true
    expect(
      getEffectiveLimits(
        {
          plan: "STANDARD",
          registrationSource: "SELF",
          hasPaidSubscription: true,
          planExpiresAt: "2026-11-25T00:00:00.000Z",
        },
        {
          billingEnabled: true,
          catalogLimits: { maxRegistrationsPerEvent: 2000, maxCustomDomainsPerEvent: 1 },
          configuredTierLimits: { STANDARD: { maxRegistrationsPerEvent: 650 } },
        }
      )
    ).toEqual({
      maxOpenEvents: 5,
      maxRegistrationsPerEvent: 650,
      maxCustomDomainsPerEvent: 0,
      maxUsers: 10,
    });
  });

  it("planDisplayName maps all codes to Vietnamese buyer-facing labels", () => {
    expect(planDisplayName("TRIAL")).toBe("Dùng thử");
    expect(planDisplayName("FREE")).toBe("Miễn phí");
    expect(planDisplayName("STANDARD")).toBe("Cơ bản");
    expect(planDisplayName("PREMIUM")).toBe("Nâng cao");
    expect(planDisplayName("CUSTOM")).toBe("Doanh nghiệp");
    expect(planDisplayName("SINGLE")).toBe("Lẻ 1 sự kiện");
  });

  it("Static scan (§13.2): billing modules obey clock, no LOCKED, no Zalo, single limit source, idempotent migrations", () => {
    const billingDir = path.join(process.cwd(), "lib", "billing");
    const files = fs.readdirSync(billingDir).filter((f) => f.endsWith(".ts"));

    for (const file of files) {
      const content = fs.readFileSync(path.join(billingDir, file), "utf8");
      if (file !== "clock.ts") {
        expect(content).not.toMatch(/\bDate\.now\s*\(/);
        expect(content).not.toMatch(/\bnew\s+Date\s*\(/);
      }
      expect(content).not.toMatch(/["']LOCKED["']/);
      expect(content.toLowerCase()).not.toMatch(/\b(zalo|zns|zca)\b/);
    }

    // No duplicate DEFAULT_PLAN_LIMITS table in lib/saas/limits.ts or lib/super/tenants.ts
    const saasLimits = fs.readFileSync(path.join(process.cwd(), "lib", "saas", "limits.ts"), "utf8");
    expect(saasLimits).not.toContain("DEFAULT_PLAN_LIMITS");
    const superTenants = fs.readFileSync(path.join(process.cwd(), "lib", "super", "tenants.ts"), "utf8");
    expect(superTenants).not.toContain("DEFAULT_PLAN_LIMITS");

    // Migrations 0019 and 0020 exist and use idempotent SQL
    const m19 = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0019_billing_plan_prices.sql"),
      "utf8"
    );
    expect(m19).toContain("CREATE TABLE IF NOT EXISTS public.plan_prices");
    expect(m19).toContain("ON CONFLICT (plan, cycle) DO NOTHING");
    expect(m19).toContain("49000");
    expect(m19).toContain("490000");
    expect(m19).toContain("99000");
    expect(m19).toContain("990000");

    const m20 = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0020_backfill_manual_tenants.sql"),
      "utf8"
    );
    expect(m20).toContain("UPDATE public.tenants");
    expect(m20).toContain("'MANUAL'");
  });
});
