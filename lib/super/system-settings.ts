import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import {
  getAppPathBaseUrl,
  getDomainCnameTarget,
  getSaasRootDomain,
  isOwnedRootDomain,
  isSaasEnabled,
} from "@/lib/saas/config";
import { invalidateHostCache } from "@/lib/saas/host";

export interface SystemSecurityPolicy {
  inviteExpiryHours: number;
  resetPasswordExpiryHours: number;
  maxFailedLogins: number;
  lockoutMinutes: number;
  sessionHours: number;
  passwordRemindDays: number;
}

export interface EventTierPriceConfig {
  key: string;
  label: string;
  maxGuests: number;
  priceVnd: number;
  enabled: boolean;
}

export interface SystemEmailPolicyConfig {
  eventDailyQuotaEnabled: boolean;
  eventDailyQuotasByPlan: Record<string, number>;
  maxEventEmailsPerRecipientPerDay: number;
  fallbackDailyCap: number;
  testEmailMaxPerHourPerTenant: number;
  degradedFailStreakThreshold: number;
  smtpTimeoutMs: number;
  defaultFallbackToSystem: boolean;
  healthCheckRecipientEmail: string | null;
  blockedSenderDisplayNames: string[];
}

export interface SystemEventDefaultEmailConfig {
  providerType?: "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO";
  fromName?: string | null;
  fromEmail?: string | null;
  replyTo?: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpPassEncrypted?: string | null;
  apiKeyEncrypted?: string | null;
  hasSmtpPass?: boolean;
  hasApiKey?: boolean;
}

export const DEFAULT_EMAIL_POLICY_SEED: SystemEmailPolicyConfig = {
  eventDailyQuotaEnabled: true,
  eventDailyQuotasByPlan: {
    FREE: 100,
    TRIAL: 100,
    SINGLE: 300,
    STANDARD: 1500,
    PREMIUM: 6000,
    CUSTOM: 6000,
    INTERNAL: 6000,
  },
  maxEventEmailsPerRecipientPerDay: 3,
  fallbackDailyCap: 500,
  testEmailMaxPerHourPerTenant: 5,
  degradedFailStreakThreshold: 3,
  smtpTimeoutMs: 10000,
  defaultFallbackToSystem: true,
  healthCheckRecipientEmail: null,
  blockedSenderDisplayNames: [
    "picity",
    "ngan hang",
    "ngân hàng",
    "vietcombank",
    "techcombank",
    "bidv",
    "vietinbank",
    "agribank",
    "mb bank",
    "cong an",
    "công an",
    "chinh phu",
    "chính phủ",
    "bo tai chinh",
    "bộ tài chính",
    "cuc thue",
    "cục thuế",
  ],
};

export interface SystemOperationalDefaults {
  defaultLcdWelcomeSeconds: number;
  defaultTicketExpiresHoursAfterEnd: number;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  dataPushEnabled: boolean;
  lockdownEnabled: boolean;
  lockdownReason: string | null;
  lockdownUpdatedAt: string | null;
  lockdownUpdatedBy: string | null;
  trialDays: number;
  planPrices: Record<string, number>;
  eventTierPrices: EventTierPriceConfig[];
  refundApprovalThreshold: number;
  tierLimits?: Record<
    string,
    {
      maxOpenEvents?: number;
      maxRegistrationsPerEvent?: number;
      maxCustomDomainsPerEvent?: number;
      maxUsers?: number;
    }
  >;
  sellerInfo?: {
    legalName?: string | null;
    taxCode?: string | null;
    address?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    disclaimer?: string | null;
  } | null;
  disposableEmailDomains?: string[];
  emailPolicy: SystemEmailPolicyConfig;
  eventDefaultEmail?: SystemEventDefaultEmailConfig | null;
}

export interface SystemBrandingDefaults {
  primaryColor: string;
  secondaryColor: string;
  fontKey: string;
  logoUrl: string | null;
  poweredByText: string;
}

export interface SystemSettingsView {
  saas: {
    allowNewTenantCustomDomains: boolean;
    defaultMaxCustomDomainsPerEvent: number | null;
    defaultPlan: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
    wildcardSubdomainConfigured: boolean;
    saasEnabled: boolean;
    rootDomain: string | null;
    rootDomainOwned: boolean;
    subdomainActive: boolean;
    appBaseUrl: string;
    domainCnameTarget: string;
  };
  security: SystemSecurityPolicy;
  operational: SystemOperationalDefaults;
  systemEmailTemplates: Record<string, any>;
  systemBranding: SystemBrandingDefaults;
  cronHealth: Record<string, any>;
}

const DEFAULT_SECURITY_POLICY: SystemSecurityPolicy = {
  inviteExpiryHours: 48,
  resetPasswordExpiryHours: 1,
  maxFailedLogins: 5,
  lockoutMinutes: 15,
  sessionHours: 12,
  passwordRemindDays: 180,
};

const DEFAULT_OPERATIONAL_DEFAULTS: SystemOperationalDefaults = {
  defaultLcdWelcomeSeconds: 10,
  defaultTicketExpiresHoursAfterEnd: 12,
  maintenanceMode: false,
  maintenanceMessage: null,
  dataPushEnabled: true,
  lockdownEnabled: false,
  lockdownReason: null,
  lockdownUpdatedAt: null,
  lockdownUpdatedBy: null,
  trialDays: 14,
  planPrices: {},
  eventTierPrices: [],
  refundApprovalThreshold: 500000,
  tierLimits: {},
  sellerInfo: null,
  disposableEmailDomains: [],
  emailPolicy: DEFAULT_EMAIL_POLICY_SEED,
  eventDefaultEmail: null,
};

export function normalizeEmailPolicy(raw: any): SystemEmailPolicyConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  const quotasSrc =
    src.eventDailyQuotasByPlan && typeof src.eventDailyQuotasByPlan === "object"
      ? (src.eventDailyQuotasByPlan as Record<string, any>)
      : {};
  const eventDailyQuotasByPlan: Record<string, number> = {};
  for (const [k, defVal] of Object.entries(DEFAULT_EMAIL_POLICY_SEED.eventDailyQuotasByPlan)) {
    const v = quotasSrc[k];
    eventDailyQuotasByPlan[k] =
      v !== undefined && v !== null && Number.isFinite(Number(v)) && Number(v) >= 0
        ? Math.floor(Number(v))
        : defVal;
  }
  for (const [k, v] of Object.entries(quotasSrc)) {
    const upper = String(k).trim().toUpperCase();
    if (upper && Number.isFinite(Number(v)) && Number(v) >= 0) {
      eventDailyQuotasByPlan[upper] = Math.floor(Number(v));
    }
  }

  return {
    eventDailyQuotaEnabled:
      src.eventDailyQuotaEnabled !== undefined
        ? Boolean(src.eventDailyQuotaEnabled)
        : DEFAULT_EMAIL_POLICY_SEED.eventDailyQuotaEnabled,
    eventDailyQuotasByPlan,
    maxEventEmailsPerRecipientPerDay:
      Number.isFinite(Number(src.maxEventEmailsPerRecipientPerDay)) &&
      Number(src.maxEventEmailsPerRecipientPerDay) >= 1
        ? Math.floor(Number(src.maxEventEmailsPerRecipientPerDay))
        : DEFAULT_EMAIL_POLICY_SEED.maxEventEmailsPerRecipientPerDay,
    fallbackDailyCap:
      Number.isFinite(Number(src.fallbackDailyCap)) && Number(src.fallbackDailyCap) >= 0
        ? Math.floor(Number(src.fallbackDailyCap))
        : DEFAULT_EMAIL_POLICY_SEED.fallbackDailyCap,
    testEmailMaxPerHourPerTenant:
      Number.isFinite(Number(src.testEmailMaxPerHourPerTenant)) &&
      Number(src.testEmailMaxPerHourPerTenant) >= 1
        ? Math.floor(Number(src.testEmailMaxPerHourPerTenant))
        : DEFAULT_EMAIL_POLICY_SEED.testEmailMaxPerHourPerTenant,
    degradedFailStreakThreshold:
      Number.isFinite(Number(src.degradedFailStreakThreshold)) &&
      Number(src.degradedFailStreakThreshold) >= 1
        ? Math.floor(Number(src.degradedFailStreakThreshold))
        : DEFAULT_EMAIL_POLICY_SEED.degradedFailStreakThreshold,
    smtpTimeoutMs:
      Number.isFinite(Number(src.smtpTimeoutMs)) && Number(src.smtpTimeoutMs) >= 1000
        ? Math.min(10000, Math.floor(Number(src.smtpTimeoutMs)))
        : DEFAULT_EMAIL_POLICY_SEED.smtpTimeoutMs,
    defaultFallbackToSystem:
      src.defaultFallbackToSystem !== undefined
        ? Boolean(src.defaultFallbackToSystem)
        : DEFAULT_EMAIL_POLICY_SEED.defaultFallbackToSystem,
    healthCheckRecipientEmail:
      typeof src.healthCheckRecipientEmail === "string" && src.healthCheckRecipientEmail.trim()
        ? src.healthCheckRecipientEmail.trim().toLowerCase()
        : null,
    blockedSenderDisplayNames: Array.isArray(src.blockedSenderDisplayNames)
      ? src.blockedSenderDisplayNames.map((s: any) => String(s).trim().toLowerCase()).filter(Boolean)
      : [...DEFAULT_EMAIL_POLICY_SEED.blockedSenderDisplayNames],
  };
}

function redactEventDefaultEmailForView(
  raw: SystemEventDefaultEmailConfig | null | undefined
): SystemEventDefaultEmailConfig | null {
  if (!raw || typeof raw !== "object") return null;
  return {
    providerType: raw.providerType || "SMTP",
    fromName: raw.fromName || null,
    fromEmail: raw.fromEmail || null,
    replyTo: raw.replyTo || null,
    smtpHost: raw.smtpHost || null,
    smtpPort: raw.smtpPort ?? null,
    smtpUser: raw.smtpUser || null,
    hasSmtpPass: Boolean(raw.smtpPassEncrypted),
    hasApiKey: Boolean(raw.apiKeyEncrypted),
  };
}

function sanitizeOperationalDefaultsForAudit(ops: SystemOperationalDefaults): SystemOperationalDefaults {
  return {
    ...ops,
    eventDefaultEmail: redactEventDefaultEmailForView(ops.eventDefaultEmail),
  };
}

const DEFAULT_SYSTEM_BRANDING: SystemBrandingDefaults = {
  primaryColor: "#0A2969",
  secondaryColor: "#00D2D3",
  fontKey: "be-vietnam-pro",
  logoUrl: null,
  poweredByText: "Check-in bởi Picity",
};

const SETTINGS_CACHE_TTL_MS = 15_000;
const SYSTEM_CONFIG_AUDIT_ACTION = "system.config.change";

declare global {
  // eslint-disable-next-line no-var
  var __systemSettingsCache:
    | {
        allowNewTenantCustomDomains: boolean;
        defaultMaxCustomDomainsPerEvent: number | null;
        defaultPlan: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
        wildcardSubdomainConfigured: boolean;
        security: SystemSecurityPolicy;
        operational: SystemOperationalDefaults;
        systemEmailTemplates: Record<string, any>;
        systemBranding: SystemBrandingDefaults;
        cronHealth: Record<string, any>;
        expiresAt: number;
      }
    | undefined;
}

function isUndefinedTableError(err: any): boolean {
  return err?.code === "42P01" || err?.cause?.code === "42P01";
}

export function invalidateSystemSettingsCache(): void {
  global.__systemSettingsCache = undefined;
}

function enrichSettingsView(raw: {
  allowNewTenantCustomDomains: boolean;
  defaultMaxCustomDomainsPerEvent: number | null;
  defaultPlan: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
  wildcardSubdomainConfigured: boolean;
  security: SystemSecurityPolicy;
  operational: SystemOperationalDefaults;
  systemEmailTemplates: Record<string, any>;
  systemBranding: SystemBrandingDefaults;
  cronHealth: Record<string, any>;
}): SystemSettingsView {
  const rootDomain = getSaasRootDomain();
  const rootDomainOwned = isOwnedRootDomain(rootDomain);
  const saasEnabled = isSaasEnabled();
  const subdomainActive = Boolean(
    saasEnabled && rootDomainOwned && raw.wildcardSubdomainConfigured
  );

  return {
    saas: {
      allowNewTenantCustomDomains: raw.allowNewTenantCustomDomains,
      defaultMaxCustomDomainsPerEvent: raw.defaultMaxCustomDomainsPerEvent,
      defaultPlan: raw.defaultPlan,
      wildcardSubdomainConfigured: raw.wildcardSubdomainConfigured,
      saasEnabled,
      rootDomain,
      rootDomainOwned,
      subdomainActive,
      appBaseUrl: getAppPathBaseUrl(),
      domainCnameTarget: getDomainCnameTarget(),
    },
    security: raw.security,
    operational: {
      ...raw.operational,
      eventDefaultEmail: redactEventDefaultEmailForView(raw.operational.eventDefaultEmail),
    },
    systemEmailTemplates: raw.systemEmailTemplates,
    systemBranding: raw.systemBranding,
    cronHealth: raw.cronHealth,
  };
}

function normalizeStoredState(row: {
  allowNewTenantCustomDomains?: boolean;
  defaultMaxCustomDomainsPerEvent?: number | null;
  defaultPlan?: string | null;
  wildcardSubdomainConfigured?: boolean;
  securityPolicy?: any;
  operationalDefaults?: any;
  systemEmailTemplates?: any;
  systemBranding?: any;
  cronHealth?: any;
}) {
  const sec = (row.securityPolicy || {}) as Partial<SystemSecurityPolicy>;
  const ops = (row.operationalDefaults || {}) as Partial<SystemOperationalDefaults>;
  const brand = (row.systemBranding || {}) as Partial<SystemBrandingDefaults>;
  const plan =
    row.defaultPlan === "INTERNAL" ||
    row.defaultPlan === "STANDARD" ||
    row.defaultPlan === "PREMIUM" ||
    row.defaultPlan === "CUSTOM"
      ? row.defaultPlan
      : "STANDARD";

  return {
    allowNewTenantCustomDomains:
      typeof row.allowNewTenantCustomDomains === "boolean"
        ? row.allowNewTenantCustomDomains
        : true,
    defaultMaxCustomDomainsPerEvent:
      typeof row.defaultMaxCustomDomainsPerEvent === "number"
        ? row.defaultMaxCustomDomainsPerEvent
        : null,
    defaultPlan: plan as "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM",
    wildcardSubdomainConfigured:
      typeof row.wildcardSubdomainConfigured === "boolean"
        ? row.wildcardSubdomainConfigured
        : process.env.SAAS_WILDCARD_CONFIGURED === "true",
    security: {
      inviteExpiryHours: Number(sec.inviteExpiryHours ?? DEFAULT_SECURITY_POLICY.inviteExpiryHours),
      resetPasswordExpiryHours: Number(
        sec.resetPasswordExpiryHours ?? DEFAULT_SECURITY_POLICY.resetPasswordExpiryHours
      ),
      maxFailedLogins: Number(sec.maxFailedLogins ?? DEFAULT_SECURITY_POLICY.maxFailedLogins),
      lockoutMinutes: Number(sec.lockoutMinutes ?? DEFAULT_SECURITY_POLICY.lockoutMinutes),
      sessionHours: Number(sec.sessionHours ?? DEFAULT_SECURITY_POLICY.sessionHours),
      passwordRemindDays: Number(
        sec.passwordRemindDays ?? DEFAULT_SECURITY_POLICY.passwordRemindDays
      ),
    },
    operational: {
      defaultLcdWelcomeSeconds: Number(
        ops.defaultLcdWelcomeSeconds ?? DEFAULT_OPERATIONAL_DEFAULTS.defaultLcdWelcomeSeconds
      ),
      defaultTicketExpiresHoursAfterEnd: Number(
        ops.defaultTicketExpiresHoursAfterEnd ??
          DEFAULT_OPERATIONAL_DEFAULTS.defaultTicketExpiresHoursAfterEnd
      ),
      maintenanceMode: Boolean(
        ops.maintenanceMode ?? DEFAULT_OPERATIONAL_DEFAULTS.maintenanceMode
      ),
      maintenanceMessage:
        typeof ops.maintenanceMessage === "string" && ops.maintenanceMessage.trim()
          ? ops.maintenanceMessage.trim()
          : null,
      dataPushEnabled:
        ops.dataPushEnabled !== undefined
          ? Boolean(ops.dataPushEnabled)
          : DEFAULT_OPERATIONAL_DEFAULTS.dataPushEnabled,
      lockdownEnabled: Boolean(ops.lockdownEnabled ?? false),
      lockdownReason:
        typeof ops.lockdownReason === "string" && ops.lockdownReason.trim()
          ? ops.lockdownReason.trim()
          : null,
      lockdownUpdatedAt:
        typeof ops.lockdownUpdatedAt === "string" ? ops.lockdownUpdatedAt : null,
      lockdownUpdatedBy:
        typeof ops.lockdownUpdatedBy === "string" ? ops.lockdownUpdatedBy : null,
      trialDays: Math.max(
        1,
        Math.floor(Number(ops.trialDays ?? DEFAULT_OPERATIONAL_DEFAULTS.trialDays))
      ),
      planPrices:
        ops.planPrices && typeof ops.planPrices === "object"
          ? (ops.planPrices as Record<string, number>)
          : {},
      eventTierPrices: Array.isArray(ops.eventTierPrices)
        ? (ops.eventTierPrices as EventTierPriceConfig[])
        : [],
      refundApprovalThreshold: Math.max(
        0,
        Math.floor(
          Number(
            ops.refundApprovalThreshold ??
              (ops as Record<string, any>).refundApprovalThresholdVnd ??
              DEFAULT_OPERATIONAL_DEFAULTS.refundApprovalThreshold
          )
        )
      ),
      tierLimits:
        ops.tierLimits && typeof ops.tierLimits === "object"
          ? ops.tierLimits
          : {},
      sellerInfo:
        ops.sellerInfo && typeof ops.sellerInfo === "object"
          ? ops.sellerInfo
          : null,
      disposableEmailDomains: Array.isArray(ops.disposableEmailDomains)
        ? ops.disposableEmailDomains
            .map((d) => String(d).trim().toLowerCase())
            .filter(Boolean)
        : [],
      emailPolicy: normalizeEmailPolicy((ops as Record<string, any>).emailPolicy),
      eventDefaultEmail:
        ops.eventDefaultEmail && typeof ops.eventDefaultEmail === "object"
          ? (ops.eventDefaultEmail as SystemEventDefaultEmailConfig)
          : null,
    },
    systemEmailTemplates:
      row.systemEmailTemplates && typeof row.systemEmailTemplates === "object"
        ? row.systemEmailTemplates
        : {},
    systemBranding: {
      primaryColor:
        typeof brand.primaryColor === "string" && /^#[0-9a-fA-F]{6}$/.test(brand.primaryColor)
          ? brand.primaryColor
          : DEFAULT_SYSTEM_BRANDING.primaryColor,
      secondaryColor:
        typeof brand.secondaryColor === "string" && /^#[0-9a-fA-F]{6}$/.test(brand.secondaryColor)
          ? brand.secondaryColor
          : DEFAULT_SYSTEM_BRANDING.secondaryColor,
      fontKey:
        typeof brand.fontKey === "string" && brand.fontKey.trim()
          ? brand.fontKey.trim()
          : DEFAULT_SYSTEM_BRANDING.fontKey,
      logoUrl: typeof brand.logoUrl === "string" && brand.logoUrl.trim() ? brand.logoUrl.trim() : null,
      poweredByText:
        typeof brand.poweredByText === "string" && brand.poweredByText.trim()
          ? brand.poweredByText.trim()
          : DEFAULT_SYSTEM_BRANDING.poweredByText,
    },
    cronHealth:
      row.cronHealth && typeof row.cronHealth === "object" ? (row.cronHealth as Record<string, any>) : {},
  };
}

export async function getSystemSettings(): Promise<SystemSettingsView> {
  const cached = global.__systemSettingsCache;
  if (cached && cached.expiresAt > Date.now()) {
    return enrichSettingsView(cached);
  }

  let state = normalizeStoredState({});

  try {
    const [row] = await db
      .select()
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, "default"))
      .limit(1);

    if (row) {
      state = normalizeStoredState(row);
    } else {
      // Check latest audit snapshot if default row not yet inserted
      const [latestAudit] = await db
        .select({ detail: schema.auditLogs.detail })
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.action, SYSTEM_CONFIG_AUDIT_ACTION),
            eq(schema.auditLogs.entityType, "system_config")
          )
        )
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(1);
      if (latestAudit?.detail && typeof (latestAudit.detail as any).after === "object") {
        state = normalizeStoredState((latestAudit.detail as any).after);
      }
    }
  } catch (err: any) {
    if (!isUndefinedTableError(err)) {
      throw err;
    }
    // Fallback before migration 0008 runs on DB: reconstruct from audit_logs
    const [latestAudit] = await db
      .select({ detail: schema.auditLogs.detail })
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.action, SYSTEM_CONFIG_AUDIT_ACTION),
          eq(schema.auditLogs.entityType, "system_config")
        )
      )
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(1);

    if (latestAudit?.detail && typeof (latestAudit.detail as any).after === "object") {
      state = normalizeStoredState((latestAudit.detail as any).after);
    }
  }

  global.__systemSettingsCache = {
    ...state,
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
  };

  return enrichSettingsView(state);
}

export async function isWildcardSubdomainReady(): Promise<boolean> {
  if (!isSaasEnabled()) return false;
  const rootDomain = getSaasRootDomain();
  if (!isOwnedRootDomain(rootDomain)) return false;

  const settings = await getSystemSettings();
  return settings.saas.wildcardSubdomainConfigured === true;
}

export async function isSystemDataPushEnabled(): Promise<boolean> {
  const settings = await getSystemSettings();
  return settings.operational.dataPushEnabled !== false;
}

export async function isSystemLockdownEnabled(): Promise<boolean> {
  const settings = await getSystemSettings();
  return settings.operational.lockdownEnabled === true;
}

export async function getSystemLockdownState() {
  const settings = await getSystemSettings();
  return {
    enabled: settings.operational.lockdownEnabled === true,
    reason: settings.operational.lockdownReason || null,
    updatedAt: settings.operational.lockdownUpdatedAt || null,
    updatedBy: settings.operational.lockdownUpdatedBy || null,
    maintenanceMode: settings.operational.maintenanceMode === true,
    maintenanceMessage: settings.operational.maintenanceMessage || null,
  };
}

export async function setSystemLockdown(params: {
  actorUserId: string;
  enabled: boolean;
  reason: string;
  keepSessionId?: string | null;
  ip?: string | null;
}) {
  const cleanReason = typeof params.reason === "string" ? params.reason.trim() : "";
  if (!cleanReason || cleanReason.length < 3) {
    const err: any = new Error("Vui lòng nhập lý do bật/tắt khoá khẩn cấp (tối thiểu 3 ký tự).");
    err.statusCode = 422;
    err.code = "REASON_REQUIRED";
    throw err;
  }

  const nowIso = new Date().toISOString();
  const updated = await updateSystemSettings(
    params.actorUserId,
    {
      operational: {
        lockdownEnabled: params.enabled,
        lockdownReason: cleanReason,
        lockdownUpdatedAt: nowIso,
        lockdownUpdatedBy: params.actorUserId,
      },
    },
    params.ip
  );

  let revokedSessionsCount = 0;
  if (params.enabled) {
    const conditions = [isNull(schema.userSessions.revokedAt)];
    if (params.keepSessionId) {
      conditions.push(ne(schema.userSessions.id, params.keepSessionId));
    }
    const revoked = await db
      .update(schema.userSessions)
      .set({
        revokedAt: nowIso,
        revokeReason: "SYSTEM_LOCKDOWN",
      })
      .where(and(...conditions))
      .returning({ id: schema.userSessions.id });
    revokedSessionsCount = revoked.length;
  }

  await logAudit({
    tenantId: null,
    actorUserId: params.actorUserId,
    action: params.enabled ? "system.lockdown.on" : "system.lockdown.off",
    entityType: "system_config",
    entityId: null,
    detail: {
      enabled: params.enabled,
      reason: cleanReason,
      revokedSessionsCount,
    },
    ip: params.ip,
  });

  return {
    enabled: updated.operational.lockdownEnabled,
    reason: updated.operational.lockdownReason,
    updatedAt: updated.operational.lockdownUpdatedAt,
    updatedBy: updated.operational.lockdownUpdatedBy,
    revokedSessionsCount,
  };
}

export interface UpdateSystemSettingsInput {
  saas?: {
    allowNewTenantCustomDomains?: boolean;
    defaultMaxCustomDomainsPerEvent?: number | null;
    defaultPlan?: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
    wildcardSubdomainConfigured?: boolean;
  };
  security?: Partial<SystemSecurityPolicy>;
  operational?: Partial<SystemOperationalDefaults>;
  systemEmailTemplates?: Record<string, any>;
  systemBranding?: Partial<SystemBrandingDefaults>;
}

export async function getInternalEventDefaultEmailConfig(): Promise<SystemEventDefaultEmailConfig | null> {
  await getSystemSettings();
  const cached = global.__systemSettingsCache;
  return cached?.operational?.eventDefaultEmail || null;
}

export async function getEffectiveEmailPolicy(): Promise<SystemEmailPolicyConfig> {
  try {
    const sys = await getSystemSettings();
    return sys.operational?.emailPolicy || DEFAULT_EMAIL_POLICY_SEED;
  } catch {
    return DEFAULT_EMAIL_POLICY_SEED;
  }
}

export async function updateSystemSettings(
  actorUserId: string,
  input: UpdateSystemSettingsInput,
  ip?: string | null
): Promise<SystemSettingsView> {
  const before = await getSystemSettings();
  const rawExistingEventEmail = global.__systemSettingsCache?.operational?.eventDefaultEmail ?? null;

  const nextAllowCustom =
    input.saas?.allowNewTenantCustomDomains !== undefined
      ? Boolean(input.saas.allowNewTenantCustomDomains)
      : before.saas.allowNewTenantCustomDomains;

  const nextMaxDomains =
    input.saas?.defaultMaxCustomDomainsPerEvent !== undefined
      ? input.saas.defaultMaxCustomDomainsPerEvent === null
        ? null
        : Math.max(0, Math.floor(Number(input.saas.defaultMaxCustomDomainsPerEvent)))
      : before.saas.defaultMaxCustomDomainsPerEvent;

  const nextDefaultPlan =
    input.saas?.defaultPlan &&
    ["INTERNAL", "STANDARD", "PREMIUM", "CUSTOM"].includes(input.saas.defaultPlan)
      ? input.saas.defaultPlan
      : before.saas.defaultPlan;

  const nextWildcard =
    input.saas?.wildcardSubdomainConfigured !== undefined
      ? Boolean(input.saas.wildcardSubdomainConfigured)
      : before.saas.wildcardSubdomainConfigured;

  const nextSecurity: SystemSecurityPolicy = {
    inviteExpiryHours: Math.max(
      1,
      Math.floor(Number(input.security?.inviteExpiryHours ?? before.security.inviteExpiryHours))
    ),
    resetPasswordExpiryHours: Math.max(
      1,
      Math.floor(
        Number(input.security?.resetPasswordExpiryHours ?? before.security.resetPasswordExpiryHours)
      )
    ),
    maxFailedLogins: Math.max(
      1,
      Math.floor(Number(input.security?.maxFailedLogins ?? before.security.maxFailedLogins))
    ),
    lockoutMinutes: Math.max(
      1,
      Math.floor(Number(input.security?.lockoutMinutes ?? before.security.lockoutMinutes))
    ),
    sessionHours: Math.max(
      1,
      Math.floor(Number(input.security?.sessionHours ?? before.security.sessionHours))
    ),
    passwordRemindDays: Math.max(
      1,
      Math.floor(Number(input.security?.passwordRemindDays ?? before.security.passwordRemindDays))
    ),
  };

  const rawLcd = Number(
    input.operational?.defaultLcdWelcomeSeconds ?? before.operational.defaultLcdWelcomeSeconds
  );
  const nextOperational: SystemOperationalDefaults = {
    defaultLcdWelcomeSeconds: Math.min(30, Math.max(5, Math.floor(rawLcd))),
    defaultTicketExpiresHoursAfterEnd: Math.max(
      1,
      Math.floor(
        Number(
          input.operational?.defaultTicketExpiresHoursAfterEnd ??
            before.operational.defaultTicketExpiresHoursAfterEnd
        )
      )
    ),
    maintenanceMode:
      input.operational?.maintenanceMode !== undefined
        ? Boolean(input.operational.maintenanceMode)
        : before.operational.maintenanceMode,
    maintenanceMessage:
      input.operational?.maintenanceMessage !== undefined
        ? input.operational.maintenanceMessage?.trim() || null
        : before.operational.maintenanceMessage,
    dataPushEnabled:
      input.operational?.dataPushEnabled !== undefined
        ? Boolean(input.operational.dataPushEnabled)
        : before.operational.dataPushEnabled,
    lockdownEnabled:
      input.operational?.lockdownEnabled !== undefined
        ? Boolean(input.operational.lockdownEnabled)
        : before.operational.lockdownEnabled,
    lockdownReason:
      input.operational?.lockdownReason !== undefined
        ? input.operational.lockdownReason?.trim() || null
        : before.operational.lockdownReason,
    lockdownUpdatedAt:
      input.operational?.lockdownUpdatedAt !== undefined
        ? input.operational.lockdownUpdatedAt
        : before.operational.lockdownUpdatedAt,
    lockdownUpdatedBy:
      input.operational?.lockdownUpdatedBy !== undefined
        ? input.operational.lockdownUpdatedBy
        : before.operational.lockdownUpdatedBy,
    trialDays:
      input.operational?.trialDays !== undefined
        ? Math.max(1, Math.floor(Number(input.operational.trialDays)))
        : before.operational.trialDays,
    planPrices:
      input.operational?.planPrices !== undefined &&
      typeof input.operational.planPrices === "object"
        ? input.operational.planPrices
        : before.operational.planPrices,
    eventTierPrices:
      input.operational?.eventTierPrices !== undefined &&
      Array.isArray(input.operational.eventTierPrices)
        ? input.operational.eventTierPrices
        : before.operational.eventTierPrices,
    refundApprovalThreshold:
      input.operational?.refundApprovalThreshold !== undefined
        ? Math.max(0, Math.floor(Number(input.operational.refundApprovalThreshold)))
        : before.operational.refundApprovalThreshold,
    tierLimits:
      input.operational?.tierLimits !== undefined &&
      typeof input.operational.tierLimits === "object"
        ? input.operational.tierLimits
        : before.operational.tierLimits || {},
    sellerInfo:
      input.operational?.sellerInfo !== undefined
        ? input.operational.sellerInfo
        : before.operational.sellerInfo ?? null,
    disposableEmailDomains:
      input.operational?.disposableEmailDomains !== undefined &&
      Array.isArray(input.operational.disposableEmailDomains)
        ? input.operational.disposableEmailDomains
            .map((d) => String(d).trim().toLowerCase())
            .filter(Boolean)
        : before.operational.disposableEmailDomains || [],
    emailPolicy:
      input.operational?.emailPolicy !== undefined
        ? normalizeEmailPolicy({
            ...(before.operational.emailPolicy || DEFAULT_EMAIL_POLICY_SEED),
            ...(input.operational.emailPolicy || {}),
            eventDailyQuotasByPlan: {
              ...(before.operational.emailPolicy?.eventDailyQuotasByPlan ||
                DEFAULT_EMAIL_POLICY_SEED.eventDailyQuotasByPlan),
              ...(input.operational.emailPolicy?.eventDailyQuotasByPlan || {}),
            },
          })
        : before.operational.emailPolicy || DEFAULT_EMAIL_POLICY_SEED,
    eventDefaultEmail:
      input.operational?.eventDefaultEmail !== undefined
        ? input.operational.eventDefaultEmail
        : rawExistingEventEmail,
  };

  const nextTemplates =
    input.systemEmailTemplates !== undefined
      ? { ...before.systemEmailTemplates, ...input.systemEmailTemplates }
      : before.systemEmailTemplates;

  const nextBranding: SystemBrandingDefaults = {
    primaryColor:
      typeof input.systemBranding?.primaryColor === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(input.systemBranding.primaryColor)
        ? input.systemBranding.primaryColor
        : before.systemBranding.primaryColor,
    secondaryColor:
      typeof input.systemBranding?.secondaryColor === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(input.systemBranding.secondaryColor)
        ? input.systemBranding.secondaryColor
        : before.systemBranding.secondaryColor,
    fontKey:
      typeof input.systemBranding?.fontKey === "string" && input.systemBranding.fontKey.trim()
        ? input.systemBranding.fontKey.trim()
        : before.systemBranding.fontKey,
    logoUrl:
      input.systemBranding?.logoUrl !== undefined
        ? input.systemBranding.logoUrl?.trim() || null
        : before.systemBranding.logoUrl,
    poweredByText:
      typeof input.systemBranding?.poweredByText === "string" &&
      input.systemBranding.poweredByText.trim()
        ? input.systemBranding.poweredByText.trim()
        : before.systemBranding.poweredByText,
  };

  const snapshot = {
    allowNewTenantCustomDomains: nextAllowCustom,
    defaultMaxCustomDomainsPerEvent: nextMaxDomains,
    defaultPlan: nextDefaultPlan,
    wildcardSubdomainConfigured: nextWildcard,
    securityPolicy: nextSecurity,
    operationalDefaults: nextOperational,
    systemEmailTemplates: nextTemplates,
    systemBranding: nextBranding,
  };

  try {
    await db
      .insert(schema.platformSettings)
      .values({
        key: "default",
        ...snapshot,
        updatedBy: actorUserId,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: schema.platformSettings.key,
        set: {
          ...snapshot,
          updatedBy: actorUserId,
          updatedAt: new Date().toISOString(),
        },
      });
  } catch (err: any) {
    if (!isUndefinedTableError(err)) {
      throw err;
    }
  }

  global.__systemSettingsCache = {
    allowNewTenantCustomDomains: nextAllowCustom,
    defaultMaxCustomDomainsPerEvent: nextMaxDomains,
    defaultPlan: nextDefaultPlan,
    wildcardSubdomainConfigured: nextWildcard,
    security: nextSecurity,
    operational: nextOperational,
    systemEmailTemplates: nextTemplates,
    systemBranding: nextBranding,
    cronHealth: before.cronHealth,
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
  };

  invalidateHostCache();

  if (nextOperational.dataPushEnabled === false) {
    const nowIso = new Date().toISOString();
    await db
      .update(schema.jobs)
      .set({
        status: "FAILED",
        lastError: "Đã huỷ do Super Admin tắt công tắc tổng đẩy dữ liệu (dataPushEnabled = false)",
        updatedAt: nowIso,
      })
      .where(and(eq(schema.jobs.type, "PUSH_REGISTRATION"), eq(schema.jobs.status, "QUEUED")));

    await db
      .update(schema.integrationDeliveries)
      .set({
        status: "FAILED",
        lastError: "Đã huỷ do Super Admin tắt công tắc tổng đẩy dữ liệu",
        updatedAt: nowIso,
      })
      .where(eq(schema.integrationDeliveries.status, "QUEUED"));
  }

  await logAudit({
    tenantId: null,
    actorUserId,
    action: SYSTEM_CONFIG_AUDIT_ACTION,
    entityType: "system_config",
    entityId: null,
    detail: {
      before: {
        allowNewTenantCustomDomains: before.saas.allowNewTenantCustomDomains,
        defaultMaxCustomDomainsPerEvent: before.saas.defaultMaxCustomDomainsPerEvent,
        defaultPlan: before.saas.defaultPlan,
        wildcardSubdomainConfigured: before.saas.wildcardSubdomainConfigured,
        securityPolicy: before.security,
        operationalDefaults: sanitizeOperationalDefaultsForAudit(before.operational),
        systemBranding: before.systemBranding,
      },
      after: {
        ...snapshot,
        operationalDefaults: sanitizeOperationalDefaultsForAudit(snapshot.operationalDefaults),
      },
    },
    ip,
  });

  return enrichSettingsView({
    allowNewTenantCustomDomains: nextAllowCustom,
    defaultMaxCustomDomainsPerEvent: nextMaxDomains,
    defaultPlan: nextDefaultPlan,
    wildcardSubdomainConfigured: nextWildcard,
    security: nextSecurity,
    operational: nextOperational,
    systemEmailTemplates: nextTemplates,
    systemBranding: nextBranding,
    cronHealth: before.cronHealth,
  });
}

export async function recordCronHealth(health: {
  lastStatus: "OK" | "ERROR";
  lastRunAt?: string;
  processed?: number;
  succeeded?: number;
  failed?: number;
  remindersScheduled?: number;
  lastError?: string | null;
}) {
  let prevEmailHealth: any = undefined;
  try {
    const sys = await getSystemSettings();
    prevEmailHealth = sys.cronHealth?.systemEmailHealth;
  } catch {
    // ignore
  }

  const payload = {
    lastRunAt: health.lastRunAt || new Date().toISOString(),
    lastStatus: health.lastStatus,
    processed: health.processed ?? 0,
    succeeded: health.succeeded ?? 0,
    failed: health.failed ?? 0,
    remindersScheduled: health.remindersScheduled ?? 0,
    lastError: health.lastError ?? null,
    ...(prevEmailHealth ? { systemEmailHealth: prevEmailHealth } : {}),
  };

  try {
    await db
      .insert(schema.platformSettings)
      .values({
        key: "default",
        cronHealth: payload,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: schema.platformSettings.key,
        set: {
          cronHealth: payload,
          updatedAt: new Date().toISOString(),
        },
      });
    invalidateSystemSettingsCache();
  } catch {
    // Non-fatal telemetry update
  }
}

export async function recordSystemEmailHealth(report: {
  status: "OK" | "ERROR";
  checkedAt: string;
  checkedDateVn: string;
  systemIdentityOk: boolean;
  eventIdentityOk: boolean;
  errorMessage: string | null;
  testEmailSentTo?: string | null;
}) {
  try {
    const [row] = await db
      .select({ cronHealth: schema.platformSettings.cronHealth })
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, "default"))
      .limit(1);
    const prevCron =
      row?.cronHealth && typeof row.cronHealth === "object"
        ? (row.cronHealth as Record<string, any>)
        : {};
    const nextCron = {
      ...prevCron,
      systemEmailHealth: report,
    };
    await db
      .insert(schema.platformSettings)
      .values({
        key: "default",
        cronHealth: nextCron,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: schema.platformSettings.key,
        set: {
          cronHealth: nextCron,
          updatedAt: new Date().toISOString(),
        },
      });
    invalidateSystemSettingsCache();
  } catch {
    // Non-fatal telemetry update
  }
}
