import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import {
  getAppPathBaseUrl,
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

export interface SystemOperationalDefaults {
  defaultLcdWelcomeSeconds: number;
  defaultTicketExpiresHoursAfterEnd: number;
  maintenanceMode: boolean;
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
  };
  security: SystemSecurityPolicy;
  operational: SystemOperationalDefaults;
  systemEmailTemplates: Record<string, any>;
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
    },
    security: raw.security,
    operational: raw.operational,
    systemEmailTemplates: raw.systemEmailTemplates,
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
}) {
  const sec = (row.securityPolicy || {}) as Partial<SystemSecurityPolicy>;
  const ops = (row.operationalDefaults || {}) as Partial<SystemOperationalDefaults>;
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
    },
    systemEmailTemplates:
      row.systemEmailTemplates && typeof row.systemEmailTemplates === "object"
        ? row.systemEmailTemplates
        : {},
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
}

export async function updateSystemSettings(
  actorUserId: string,
  input: UpdateSystemSettingsInput,
  ip?: string | null
): Promise<SystemSettingsView> {
  const before = await getSystemSettings();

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
  };

  const nextTemplates =
    input.systemEmailTemplates !== undefined
      ? { ...before.systemEmailTemplates, ...input.systemEmailTemplates }
      : before.systemEmailTemplates;

  const snapshot = {
    allowNewTenantCustomDomains: nextAllowCustom,
    defaultMaxCustomDomainsPerEvent: nextMaxDomains,
    defaultPlan: nextDefaultPlan,
    wildcardSubdomainConfigured: nextWildcard,
    securityPolicy: nextSecurity,
    operationalDefaults: nextOperational,
    systemEmailTemplates: nextTemplates,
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
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
  };

  invalidateHostCache();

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
        operationalDefaults: before.operational,
      },
      after: snapshot,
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
  });
}
