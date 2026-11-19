import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { now, parseBillingDate } from "./clock";
import { isBillingEnabled } from "./config";
import { safeDbQuery } from "./safe-query";
import {
  getBillingStatus,
  getEffectiveLimits,
  isSelfServeTenant,
  type BillingStatus,
  type BillingTenantInput,
  type PlanLimits,
  type TierLimitKey,
} from "./plan-catalog";
import { getSystemSettings } from "@/lib/super/system-settings";

export type BillingAction =
  | "create_event"
  | "publish_event"
  | "add_registration"
  | "invite_user"
  | "manage_domain"
  | "use_data_push"
  | "use_embed"
  | "use_custom_email"
  | "remove_powered_by_branding"
  | "create_order"
  | "view"
  | "export"
  | "checkin"
  | "lcd";

export type GrantableFeature = "WEBHOOK" | "EMBED" | "CUSTOM_EMAIL";

export interface CanTenantInput extends BillingTenantInput {
  id: string;
  status?: string | null;
  featureFlags?: {
    customDomainsEnabled?: boolean;
    embedFormEnabled?: boolean;
    integrationsEnabled?: boolean;
    walkInEnabled?: boolean;
    bulkRemindersEnabled?: boolean;
    customEmailServerEnabled?: boolean;
    emailSendingEnabled?: boolean;
  } | null;
}

export interface CanEventInput {
  id: string;
  status?: string | null;
  capacity?: number | null;
  hasActiveEventOrder?: boolean;
  eventOrderGuestCap?: number | null;
  eventOrderValidUntil?: string | Date | null;
  featureConfiguredBeforeExpiry?: boolean;
  embedConfiguredBeforeExpiry?: boolean;
}

export interface CanOptions {
  currentNow?: Date;
  billingEnabled?: boolean;
  systemDataPushEnabled?: boolean;
  configuredTierLimits?: Partial<Record<TierLimitKey, Partial<PlanLimits>>> | null;
  catalogLimits?: Partial<PlanLimits> | null;
  activeGrants?: GrantableFeature[];
  usage?: {
    openEvents?: number;
    usersCount?: number;
    eventDomainsCount?: number;
    eventRegistrationsCount?: number;
  };
  intent?: "configure" | "execute";
  targetEventStatus?: string | null;
  requestedPartySize?: number;
}

export interface CanDecision {
  allowed: boolean;
  code?: string;
  message?: string;
  statusCode?: number;
  billingStatus: BillingStatus;
  effectiveLimits: PlanLimits;
  eventCapacity: number | null;
  hasPlanOrGrantWebhook: boolean;
  hasPlanOrGrantEmbed: boolean;
  hasPlanOrGrantCustomEmail: boolean;
}

function resolveFeatureFlagsSafe(raw: CanTenantInput["featureFlags"]) {
  return {
    customDomainsEnabled: raw?.customDomainsEnabled !== undefined ? Boolean(raw.customDomainsEnabled) : true,
    embedFormEnabled: raw?.embedFormEnabled !== undefined ? Boolean(raw.embedFormEnabled) : true,
    integrationsEnabled: raw?.integrationsEnabled !== undefined ? Boolean(raw.integrationsEnabled) : true,
    customEmailServerEnabled:
      raw?.customEmailServerEnabled !== undefined ? Boolean(raw.customEmailServerEnabled) : true,
    emailSendingEnabled:
      raw?.emailSendingEnabled !== undefined ? Boolean(raw.emailSendingEnabled) : true,
  };
}

function planAllowsAdvancedFeature(params: {
  plan: string;
  billingStatus: BillingStatus;
  isSelfServe: boolean;
  billingEnabled: boolean;
}): boolean {
  if (!params.billingEnabled) return true;
  const planUpper = String(params.plan || "INTERNAL").toUpperCase();
  if (planUpper === "INTERNAL") return true;

  // Trial always has full advanced features while within trial window (§2.3)
  if (params.billingStatus === "TRIAL") return true;
  if (params.billingStatus === "FREE") return false;

  // ACTIVE / GRACE / legacy MANUAL non-expired
  if (planUpper === "PREMIUM" || planUpper === "CUSTOM") return true;
  return false;
}

/**
 * Single authoritative permission & feature-gate function for Batch 2 (§3.1, §3.5, §3.6).
 * Computes live permissions at request time without storing billingStatus in DB.
 */
export function can(
  tenant: CanTenantInput,
  event: CanEventInput | null,
  action: BillingAction,
  options: CanOptions = {}
): CanDecision {
  const currentNow = options.currentNow ?? now();
  const billingEnabled = options.billingEnabled ?? isBillingEnabled();
  const systemDataPushEnabled = options.systemDataPushEnabled ?? true;
  const flags = resolveFeatureFlagsSafe(tenant.featureFlags);
  const activeGrants = new Set<GrantableFeature>(options.activeGrants || []);
  const billingStatus = getBillingStatus(tenant, currentNow);
  const selfServe = isSelfServeTenant(tenant);

  const effectiveLimits = getEffectiveLimits(tenant, {
    billingEnabled,
    currentNow,
    configuredTierLimits: options.configuredTierLimits,
    catalogLimits: options.catalogLimits,
    customDomainsFeatureEnabled: flags.customDomainsEnabled,
  });

  const eventOrderActive = Boolean(
    event?.hasActiveEventOrder &&
      (!event.eventOrderValidUntil ||
        (() => {
          const validUntilDate = parseBillingDate(event.eventOrderValidUntil);
          return Boolean(validUntilDate && validUntilDate.getTime() > currentNow.getTime());
        })())
  );

  // Event-level capacity = min(event.capacity, max(tenantLimit, singleTierGuestCap if active EVENT order))
  const singleCap =
    eventOrderActive && event?.eventOrderGuestCap != null ? event.eventOrderGuestCap : 0;
  const effectiveRegCeiling = Math.max(effectiveLimits.maxRegistrationsPerEvent, singleCap);
  const eventCapacity = !event
    ? null
    : effectiveRegCeiling === Infinity
      ? event.capacity ?? null
      : event.capacity == null
        ? effectiveRegCeiling
        : Math.min(event.capacity, effectiveRegCeiling);

  const planHasAdvanced = planAllowsAdvancedFeature({
    plan: String(tenant.plan || "INTERNAL"),
    billingStatus,
    isSelfServe: selfServe,
    billingEnabled,
  });

  // §3.5 Single feature gate formula: (planAllows || activeGrant) && system & tenant flags ON
  const webhookPlanOrGrant = planHasAdvanced || activeGrants.has("WEBHOOK");
  const embedPlanOrGrant = planHasAdvanced || activeGrants.has("EMBED");
  // Decision #16 (2026-11-19): Custom Email is opened uniformly across all plans, retaining CUSTOM_EMAIL grant & Super Admin kill-switch
  const customEmailPlanOrGrant = true || activeGrants.has("CUSTOM_EMAIL");
  const intent = options.intent ?? "configure";

  const makeDecision = (
    allowed: boolean,
    extra?: { code?: string; message?: string; statusCode?: number }
  ): CanDecision => ({
    allowed,
    code: extra?.code,
    message: extra?.message,
    statusCode: extra?.statusCode,
    billingStatus,
    effectiveLimits,
    eventCapacity,
    hasPlanOrGrantWebhook: webhookPlanOrGrant,
    hasPlanOrGrantEmbed: embedPlanOrGrant,
    hasPlanOrGrantCustomEmail: customEmailPlanOrGrant,
  });

  // Creating payment orders is ALWAYS permitted even while FREE / SUSPENDED (§3.1)
  if (action === "create_order") {
    return makeDecision(true);
  }

  // Manual Admin suspension §17.8 overrides operational actions
  if (String(tenant.status || "ACTIVE").toUpperCase() === "SUSPENDED") {
    return makeDecision(false, {
      code: "TENANT_SUSPENDED",
      message: "Tổ chức hiện đang tạm dừng hoạt động.",
      statusCode: 403,
    });
  }

  // Always open in all billing statuses (§3.1, §3.3, P2-47)
  if (action === "checkin" || action === "lcd" || action === "view" || action === "export") {
    return makeDecision(true);
  }

  // Branding removal benefit: paid ACTIVE/GRACE monthly/yearly or MANUAL/INTERNAL when billing enabled; hidden when billing disabled (§5.6)
  if (action === "remove_powered_by_branding") {
    if (!billingEnabled) return makeDecision(true);
    const planUpper = String(tenant.plan || "INTERNAL").toUpperCase();
    if (planUpper === "INTERNAL" || !selfServe) {
      return makeDecision(true);
    }
    const paidActiveOrGrace =
      Boolean(tenant.hasPaidSubscription) &&
      (billingStatus === "ACTIVE" || billingStatus === "GRACE");
    return makeDecision(paidActiveOrGrace);
  }

  // Creating an OPEN event directly or moving DRAFT/CLOSED -> OPEN (§3.6)
  if (action === "publish_event" || (action === "create_event" && options.targetEventStatus === "OPEN")) {
    if (eventOrderActive) {
      return makeDecision(true);
    }
    const usedOpen = options.usage?.openEvents ?? 0;
    if (Number.isFinite(effectiveLimits.maxOpenEvents) && usedOpen >= effectiveLimits.maxOpenEvents) {
      return makeDecision(false, {
        code: "PLAN_EVENT_LIMIT",
        message: `Đã đạt hạn mức tối đa (${effectiveLimits.maxOpenEvents} sự kiện đang mở) của gói dịch vụ.`,
        statusCode: 422,
      });
    }
    return makeDecision(true);
  }

  // Draft event creation remains available so tenants can prepare & buy SINGLE event package (§2.6, P2-34)
  if (action === "create_event") {
    return makeDecision(true);
  }

  if (action === "invite_user") {
    const usedUsers = options.usage?.usersCount ?? 0;
    if (Number.isFinite(effectiveLimits.maxUsers) && usedUsers >= effectiveLimits.maxUsers) {
      return makeDecision(false, {
        code: "PLAN_USER_LIMIT",
        message: `Đã đạt hạn mức tối đa (${effectiveLimits.maxUsers} tài khoản) của gói dịch vụ.`,
        statusCode: 422,
      });
    }
    return makeDecision(true);
  }

  if (action === "manage_domain") {
    if (!flags.customDomainsEnabled || tenant.allowCustomDomains === false) {
      return makeDecision(false, {
        code: "PLAN_FEATURE_LOCKED",
        message: "Tính năng tên miền riêng hiện chưa được bật cho gói hiện tại. Vui lòng nâng cấp để sử dụng.",
        statusCode: 403,
      });
    }
    if (effectiveLimits.maxCustomDomainsPerEvent <= 0) {
      return makeDecision(false, {
        code: "PLAN_FEATURE_LOCKED",
        message: "Gói hiện tại không bao gồm tên miền riêng. Vui lòng nâng cấp lên gói Nâng cao.",
        statusCode: 403,
      });
    }
    const usedDomains = options.usage?.eventDomainsCount ?? 0;
    if (
      Number.isFinite(effectiveLimits.maxCustomDomainsPerEvent) &&
      usedDomains >= effectiveLimits.maxCustomDomainsPerEvent
    ) {
      return makeDecision(false, {
        code: "PLAN_DOMAIN_LIMIT",
        message: `Mỗi sự kiện chỉ được cấu hình tối đa ${effectiveLimits.maxCustomDomainsPerEvent} tên miền riêng.`,
        statusCode: 422,
      });
    }
    return makeDecision(true);
  }

  if (action === "use_data_push") {
    if (!systemDataPushEnabled || !flags.integrationsEnabled) {
      return makeDecision(false, {
        code: "DATA_PUSH_DISABLED_BY_SUPER_ADMIN",
        message: "Tính năng đẩy dữ liệu đang tắt bởi Super Admin.",
        statusCode: 422,
      });
    }
    if (
      intent === "execute" &&
      event?.status === "OPEN" &&
      event.featureConfiguredBeforeExpiry
    ) {
      return makeDecision(true);
    }
    if (!webhookPlanOrGrant) {
      return makeDecision(false, {
        code: "PLAN_FEATURE_LOCKED",
        message: "Tính năng đẩy dữ liệu đăng ký dành cho gói Nâng cao. Vui lòng nâng cấp để sử dụng.",
        statusCode: 403,
      });
    }
    return makeDecision(true);
  }

  if (action === "use_embed") {
    if (!flags.embedFormEnabled) {
      return makeDecision(false, {
        code: "PLAN_FEATURE_LOCKED",
        message: "Tính năng nhúng form vào website hiện đang tắt cho tổ chức này.",
        statusCode: 403,
      });
    }
    if (
      intent === "execute" &&
      event?.status === "OPEN" &&
      event.embedConfiguredBeforeExpiry
    ) {
      return makeDecision(true);
    }
    if (!embedPlanOrGrant) {
      return makeDecision(false, {
        code: "PLAN_FEATURE_LOCKED",
        message: "Tính năng nhúng form vào website dành cho gói Nâng cao. Vui lòng nâng cấp để sử dụng.",
        statusCode: 403,
      });
    }
    return makeDecision(true);
  }

  if (action === "use_custom_email") {
    if (!flags.emailSendingEnabled) {
      return makeDecision(false, {
        code: "EMAIL_SENDING_PAUSED",
        message: "Việc gửi email sự kiện của tổ chức hiện đang được Quản trị nền tảng tạm dừng.",
        statusCode: 403,
      });
    }
    if (!flags.customEmailServerEnabled) {
      return makeDecision(false, {
        code: "FEATURE_DISABLED",
        message: "Tổ chức chưa được cấp quyền tự cấu hình máy chủ Email riêng (vui lòng liên hệ Super Admin để bật).",
        statusCode: 403,
      });
    }
    return makeDecision(customEmailPlanOrGrant);
  }

  if (action === "add_registration") {
    const usedRegs = options.usage?.eventRegistrationsCount ?? 0;
    const party = options.requestedPartySize ?? 1;
    if (eventCapacity !== null && usedRegs + party > eventCapacity) {
      return makeDecision(false, {
        code: "EVENT_FULL",
        message: "Sự kiện đã đạt tối đa số lượng khách đăng ký.",
        statusCode: 409,
      });
    }
    return makeDecision(true);
  }

  return makeDecision(true);
}

/**
 * Loads authoritative DB context needed for `can(tenant, event, action)`.
 */
export async function loadCanContext(
  tenantId: string,
  eventId?: string | null
): Promise<{
  tenant: CanTenantInput;
  event: CanEventInput | null;
  systemDataPushEnabled: boolean;
  configuredTierLimits: Partial<Record<TierLimitKey, Partial<PlanLimits>>> | null;
  catalogLimits: Partial<PlanLimits> | null;
  activeGrants: GrantableFeature[];
  poweredByText: string;
}> {
  const currentNow = now();
  const currentIso = currentNow.toISOString();

  const [tenantRows, subRows, grantRows, sysSettings, eventRows] = await Promise.all([
    db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1),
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
    getSystemSettings(),
    eventId
      ? db
          .select()
          .from(schema.events)
          .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
          .limit(1)
      : Promise.resolve([]),
  ]);
  const tenantRow = tenantRows[0] || null;
  const eventRow = eventRows[0] || null;

  if (!tenantRow) {
    return {
      tenant: { id: tenantId, plan: "INTERNAL", registrationSource: "MANUAL", status: "ACTIVE" },
      event: null,
      systemDataPushEnabled: sysSettings.operational.dataPushEnabled,
      configuredTierLimits: (sysSettings.operational.tierLimits as any) || null,
      catalogLimits: null,
      activeGrants: [],
      poweredByText: sysSettings.systemBranding.poweredByText,
    };
  }

  let catalogLimits: Partial<PlanLimits> | null = null;
  const effectivePlanKey = (tenantRow.planKey || tenantRow.plan || "INTERNAL").toUpperCase();
  try {
    const [cat] = await db
      .select()
      .from(schema.planCatalog)
      .where(eq(schema.planCatalog.key, effectivePlanKey))
      .limit(1);
    if (cat) {
      catalogLimits = {
        maxOpenEvents: cat.maxOpenEvents ?? Infinity,
        maxRegistrationsPerEvent: cat.maxRegistrationsPerEvent ?? Infinity,
        maxCustomDomainsPerEvent: cat.maxCustomDomainsPerEvent ?? Infinity,
        maxUsers: cat.maxUsers ?? Infinity,
      };
    }
  } catch {
    // Non-fatal fallback
  }

  let canEvent: CanEventInput | null = null;
  if (eventRow) {
    const [activeEventOrderRows, tierPriceRows, integrationRows] = await Promise.all([
      safeDbQuery(
        db
          .select({ validUntil: schema.orders.validUntil })
          .from(schema.orders)
          .where(
            and(
              eq(schema.orders.tenantId, tenantId),
              eq(schema.orders.kind, "EVENT"),
              eq(schema.orders.eventId, eventRow.id),
              inArray(schema.orders.status, ["PAID", "PAID_MANUAL"]),
              gt(schema.orders.validUntil, currentIso)
            )
          )
          .limit(1),
        [] as Array<{ validUntil: string | null }>
      ),
      safeDbQuery(
        db
          .select({ guestCap: schema.eventTierPrices.guestCap })
          .from(schema.eventTierPrices)
          .where(eq(schema.eventTierPrices.tier, "SINGLE"))
          .limit(1),
        [] as Array<{ guestCap: number }>
      ),
      db
        .select({ enabled: schema.eventIntegrations.enabled, updatedAt: schema.eventIntegrations.updatedAt })
        .from(schema.eventIntegrations)
        .where(eq(schema.eventIntegrations.eventId, eventRow.id))
        .limit(1),
    ]);

    const activeEventOrder = activeEventOrderRows[0] || null;
    const singleGuestCap = tierPriceRows[0]?.guestCap ?? 100;
    const tenantExp = parseBillingDate(tenantRow.planExpiresAt);
    const integrationRow = integrationRows[0] || null;
    const embedCfg = (eventRow.embedConfig as Record<string, any> | null) || {};
    const integrationBeforeExpiry = Boolean(
      integrationRow?.enabled &&
        (!tenantExp ||
          (parseBillingDate(integrationRow.updatedAt)?.getTime() ?? 0) <= tenantExp.getTime())
    );
    const embedBeforeExpiry = Boolean(
      embedCfg.enabled &&
        (!tenantExp ||
          (parseBillingDate(eventRow.updatedAt)?.getTime() ?? 0) <= tenantExp.getTime())
    );

    canEvent = {
      id: eventRow.id,
      status: eventRow.status,
      capacity: eventRow.capacity,
      hasActiveEventOrder: Boolean(activeEventOrder),
      eventOrderGuestCap: activeEventOrder ? singleGuestCap : null,
      eventOrderValidUntil: activeEventOrder?.validUntil || null,
      featureConfiguredBeforeExpiry: integrationBeforeExpiry,
      embedConfiguredBeforeExpiry: embedBeforeExpiry,
    };
  }

  return {
    tenant: {
      id: tenantRow.id,
      status: tenantRow.status,
      plan: tenantRow.plan,
      planLimits: (tenantRow.planLimits as Partial<PlanLimits> | null) || null,
      planExpiresAt: tenantRow.planExpiresAt,
      registrationSource: tenantRow.registrationSource,
      hasPaidSubscription: subRows.length > 0,
      allowCustomDomains: tenantRow.allowCustomDomains,
      maxCustomDomainsPerEvent: tenantRow.maxCustomDomainsPerEvent,
      featureFlags: (tenantRow.featureFlags as CanTenantInput["featureFlags"]) || null,
    },
    event: canEvent,
    systemDataPushEnabled: sysSettings.operational.dataPushEnabled,
    configuredTierLimits: (sysSettings.operational.tierLimits as any) || null,
    catalogLimits,
    activeGrants: grantRows
      .map((g) => g.feature)
      .filter((f): f is GrantableFeature => f === "WEBHOOK" || f === "EMBED" || f === "CUSTOM_EMAIL"),
    poweredByText: sysSettings.systemBranding.poweredByText,
  };
}
