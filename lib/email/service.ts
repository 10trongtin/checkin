import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { decryptSecret } from "@/lib/crypto/encryption";
import {
  CustomEmailStatus,
  EmailAttachment,
  EmailDeliveryKind,
  EmailProviderType,
  EmailRouteType,
  EmailSettingsResolved,
  EmailType,
  ResolvedEmailRoute,
  SendEmailOptions,
  SendEmailResult,
} from "./types";
import {
  buildDefaultMapUrl,
  composeInvitationEmail,
  composeReminderEmail,
  composeRejectionEmail,
  TemplateVariables,
  renderTemplate,
  escapeHtml,
} from "./composer";
import { sendViaMock } from "./providers/mock";
import {
  sendViaSmtp,
  verifySmtpConnection,
  type SmtpTransportFactory,
} from "./providers/smtp";
import { sendViaResend } from "./providers/resend";
import { sendViaSendGrid } from "./providers/sendgrid";
import { sendViaSes } from "./providers/ses";
import { sendViaBrevo } from "./providers/brevo";
import {
  normalizeAndValidateSmtpHostname,
  resolveSafePublicSmtpEndpoint,
  type SmtpDnsLookupFn,
  SmtpSecurityError,
  validateAllowedSmtpPort,
  validateSesEndpoint,
} from "./providers/smtp-security";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import {
  type DnsLookupAdapter,
  getEffectiveEventDomainInfo,
  isSecondLevelPublicSuffix,
  verifyEmailSenderDomainDns,
} from "@/lib/saas/domains";
import { resolveFeatureFlags } from "@/lib/saas/limits";
import {
  DEFAULT_EMAIL_POLICY_SEED,
  getEffectiveEmailPolicy,
  getInternalEventDefaultEmailConfig,
} from "@/lib/super/system-settings";

const SENDER_DNS_CACHE_TTL_MS = 5 * 60 * 1000;
const senderDnsVerificationCache = new Map<
  string,
  { verified: boolean; checkedAt: number }
>();

export function clearSenderDnsVerificationCache(domain?: string) {
  if (domain) {
    senderDnsVerificationCache.delete(domain.toLowerCase());
  } else {
    senderDnsVerificationCache.clear();
  }
}

export function doesEmailDomainMatchCustomHost(
  senderDomain: string,
  customHostname: string
): boolean {
  const s = senderDomain.trim().toLowerCase();
  const h = customHostname.trim().toLowerCase();
  if (!s || !h || isSecondLevelPublicSuffix(s)) return false;
  return h === s || h.endsWith(`.${s}`);
}

export function hasCustomEmailCredentials(
  row:
    | {
        providerType?: string | null;
        smtpHost?: string | null;
        apiKeyEncrypted?: string | null;
        apiKey?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!row) return false;
  const provider = String(row.providerType || "SMTP").toUpperCase();
  if (provider === "MOCK") return true;
  if (provider === "SMTP" || provider === "SES") {
    return Boolean(row.smtpHost && row.smtpHost.trim().length > 0);
  }
  return Boolean(
    (row.apiKeyEncrypted && row.apiKeyEncrypted.length > 0) ||
      (row.apiKey && row.apiKey.trim().length > 0)
  );
}

function normalizeCustomEmailStatus(raw: unknown): CustomEmailStatus {
  const s = String(raw || "OFF").toUpperCase();
  if (s === "UNVERIFIED" || s === "ACTIVE" || s === "DEGRADED") return s;
  return "OFF";
}

function validateTransportConfigSafe(
  cfg: {
    providerType: EmailProviderType;
    fromEmail?: string | null;
    smtpHost?: string | null;
    smtpPort?: number | null;
    apiKey?: string | null;
  },
  strict: boolean
): string | null {
  if (cfg.providerType === "MOCK") {
    return strict
      ? "Chưa cấu hình nhà cung cấp gửi email thật cho hệ thống (không thể dùng chế độ giả lập)."
      : null;
  }

  if (cfg.providerType === "SMTP") {
    if (!cfg.smtpHost || !cfg.smtpHost.trim()) {
      return "Chưa cấu hình máy chủ gửi email hệ thống (SMTP Host đang trống).";
    }
    try {
      normalizeAndValidateSmtpHostname(cfg.smtpHost);
      validateAllowedSmtpPort(cfg.smtpPort ?? 587);
    } catch (err: any) {
      return err?.message || "Cấu hình máy chủ gửi email hệ thống không hợp lệ.";
    }
    return null;
  }

  if (cfg.providerType === "SES") {
    try {
      validateSesEndpoint(cfg.smtpHost);
      validateAllowedSmtpPort(cfg.smtpPort ?? 465);
    } catch (err: any) {
      return err?.message || "Cấu hình Amazon SES hệ thống không hợp lệ.";
    }
    return null;
  }

  if (!cfg.apiKey || !cfg.apiKey.trim()) {
    return `Chưa cấu hình khoá kết nối cho nhà cung cấp ${cfg.providerType}.`;
  }
  return null;
}

function buildEnvSystemFallback(options?: {
  strictSystemConfig?: boolean;
  smtpTimeoutMs?: number;
  defaultFallbackToSystem?: boolean;
}): EmailSettingsResolved {
  const fallbackFromEmail =
    process.env.EMAIL_FALLBACK_FROM_EMAIL?.trim() ||
    process.env.EMAIL_FALLBACK_FROM?.trim() ||
    "no-reply@picity.vn";
  const envProvider = (
    process.env.EMAIL_FALLBACK_PROVIDER?.trim() ||
    process.env.EMAIL_PROVIDER?.trim() ||
    ""
  ).toUpperCase();
  const envHost = process.env.EMAIL_FALLBACK_SMTP_HOST?.trim() || null;
  const envPort = process.env.EMAIL_FALLBACK_SMTP_PORT
    ? parseInt(process.env.EMAIL_FALLBACK_SMTP_PORT, 10)
    : 587;
  const envUser = process.env.EMAIL_FALLBACK_SMTP_USER?.trim() || null;
  const envPass = process.env.EMAIL_FALLBACK_SMTP_PASS?.trim() || null;
  const envApiKey =
    process.env.EMAIL_FALLBACK_API_KEY?.trim() || process.env.EMAIL_API_KEY?.trim() || null;

  let providerType: EmailProviderType = "SMTP";
  if (
    envProvider === "SMTP" ||
    envProvider === "RESEND" ||
    envProvider === "SENDGRID" ||
    envProvider === "SES" ||
    envProvider === "BREVO" ||
    envProvider === "MOCK"
  ) {
    providerType = envProvider as EmailProviderType;
  } else if (process.env.NODE_ENV === "test" && !options?.strictSystemConfig && !envHost && !envApiKey) {
    providerType = "MOCK";
  }

  const resolved: EmailSettingsResolved = {
    providerType,
    fromName: process.env.EMAIL_FALLBACK_FROM_NAME?.trim() || "Picity Events",
    fromEmail: fallbackFromEmail,
    replyTo: process.env.EMAIL_FALLBACK_REPLY_TO?.trim() || "support@picity.vn",
    // Never default smtpHost to "localhost" (C.11 / §13)
    smtpHost: envHost,
    smtpPort: Number.isFinite(envPort) ? envPort : 587,
    smtpUser: envUser,
    smtpPass: envPass,
    apiKey: envApiKey,
    level: "LEVEL_1",
    fromDomain: fallbackFromEmail.split("@")[1] || "picity.vn",
    invitationSubject: "Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}",
    invitationBodyHtml: "",
    reminderSubject: "Nhắc lịch: {{eventName}} — Sắp diễn ra",
    reminderBodyHtml: "",
    route: "SYSTEM",
    fallbackReason: null,
    customEmailStatus: "OFF",
    fallbackToSystem: options?.defaultFallbackToSystem ?? true,
  };

  if (options?.strictSystemConfig || envHost || providerType !== "MOCK") {
    resolved.misconfiguredError = validateTransportConfigSafe(
      {
        providerType: resolved.providerType,
        fromEmail: resolved.fromEmail,
        smtpHost: resolved.smtpHost,
        smtpPort: resolved.smtpPort,
        apiKey: resolved.apiKey,
      },
      Boolean(options?.strictSystemConfig)
    );
  }

  return resolved;
}

function buildEnvEventDefaultOverrides() {
  const fromEmail = process.env.EMAIL_EVENT_FALLBACK_FROM_EMAIL?.trim() || null;
  const fromName = process.env.EMAIL_EVENT_FALLBACK_FROM_NAME?.trim() || null;
  const replyTo = process.env.EMAIL_EVENT_FALLBACK_REPLY_TO?.trim() || null;
  const smtpHost = process.env.EMAIL_EVENT_FALLBACK_SMTP_HOST?.trim() || null;
  const smtpPort = process.env.EMAIL_EVENT_FALLBACK_SMTP_PORT
    ? parseInt(process.env.EMAIL_EVENT_FALLBACK_SMTP_PORT, 10)
    : null;
  const smtpUser = process.env.EMAIL_EVENT_FALLBACK_SMTP_USER?.trim() || null;
  const smtpPass = process.env.EMAIL_EVENT_FALLBACK_SMTP_PASS?.trim() || null;
  const apiKey = process.env.EMAIL_EVENT_FALLBACK_API_KEY?.trim() || null;
  const rawProv = process.env.EMAIL_EVENT_FALLBACK_PROVIDER?.trim().toUpperCase();
  const providerType =
    rawProv === "SMTP" || rawProv === "RESEND" || rawProv === "SENDGRID" || rawProv === "SES" || rawProv === "BREVO"
      ? (rawProv as EmailProviderType)
      : null;

  return {
    providerType,
    fromName,
    fromEmail,
    replyTo,
    smtpHost,
    smtpPort: smtpPort && Number.isFinite(smtpPort) ? smtpPort : null,
    smtpUser,
    smtpPass,
    apiKey,
  };
}

function materializeRowCredentials(
  row: typeof schema.emailSettings.$inferSelect,
  route: EmailRouteType,
  level: "LEVEL_1" | "LEVEL_2",
  fromDomain: string,
  fallbackReason: string | null = null
): EmailSettingsResolved {
  return {
    id: row.id,
    tenantId: row.tenantId,
    providerType: (row.providerType as EmailProviderType) || "SMTP",
    fromName: row.fromName,
    fromEmail: row.fromEmail,
    replyTo: row.replyTo,
    smtpHost: row.smtpHost,
    smtpPort: row.smtpPort,
    smtpUser: row.smtpUser,
    smtpPass: row.smtpPassEncrypted ? decryptSecret(row.smtpPassEncrypted) : null,
    apiKey: row.apiKeyEncrypted ? decryptSecret(row.apiKeyEncrypted) : null,
    level,
    fromDomain,
    invitationSubject: row.invitationSubject,
    invitationBodyHtml: row.invitationBodyHtml,
    reminderSubject: row.reminderSubject,
    reminderBodyHtml: row.reminderBodyHtml,
    thankYouSubject: row.thankYouSubject,
    thankYouBodyHtml: row.thankYouBodyHtml,
    route,
    fallbackReason,
    customEmailStatus: normalizeCustomEmailStatus((row as any).customEmailStatus),
    fallbackToSystem:
      typeof (row as any).fallbackToSystem === "boolean" ? (row as any).fallbackToSystem : true,
  };
}

/**
 * Single authoritative email routing resolver (Phase 1 §8.4 C.1, §10.5, §17.6; Phase 2 §11):
 * - SYSTEM_CRITICAL / SYSTEM_NOTICE: ALWAYS routes through SYSTEM identity (`he-thong@...`), bypassing all tenant/domain config (E-01).
 * - EVENT: DOMAIN (verified + active credential) -> TENANT (enabled && customEmailStatus === ACTIVE) -> EVENT_DEFAULT system identity (`thiep@...` or SYSTEM fallback).
 * - Never defaults to "localhost" (C.11 / E-22).
 */
export async function resolveEmailRoute(
  kind: EmailDeliveryKind,
  tenantId?: string | null,
  eventDomainId?: string | null,
  options?: {
    dnsAdapter?: DnsLookupAdapter;
    forceFreshDnsCheck?: boolean;
    strictSystemConfig?: boolean;
    allowUnverifiedCustomPreview?: boolean;
  }
): Promise<ResolvedEmailRoute> {
  const emailPolicy = await getEffectiveEmailPolicy().catch(() => DEFAULT_EMAIL_POLICY_SEED);
  const defaultFallback = buildEnvSystemFallback({
    strictSystemConfig: options?.strictSystemConfig,
    smtpTimeoutMs: emailPolicy.smtpTimeoutMs,
    defaultFallbackToSystem: emailPolicy.defaultFallbackToSystem,
  });

  const getSystemRow = async () => {
    const rows = await db
      .select()
      .from(schema.emailSettings)
      .where(eq(schema.emailSettings.scope, "SYSTEM"))
      .limit(1);
    return rows[0] || null;
  };

  const resolveSystemIdentity = async (): Promise<EmailSettingsResolved> => {
    const sysRow = await getSystemRow().catch(() => null);
    if (!sysRow) {
      return defaultFallback;
    }

    const fromDomain = sysRow.fromEmail.split("@")[1] || "picity.vn";
    const sysCreds = materializeRowCredentials(sysRow, "SYSTEM", "LEVEL_1", fromDomain, null);

    // If DB SYSTEM row has no host/key yet, merge env fallback transport (still never "localhost")
    if (!hasCustomEmailCredentials(sysRow)) {
      const hasEnvTransport = Boolean(defaultFallback.smtpHost || defaultFallback.apiKey);
      if (hasEnvTransport || (process.env.NODE_ENV === "test" && !options?.strictSystemConfig)) {
        sysCreds.providerType = defaultFallback.providerType;
        sysCreds.smtpHost = defaultFallback.smtpHost;
        sysCreds.smtpPort = defaultFallback.smtpPort;
        sysCreds.smtpUser = defaultFallback.smtpUser;
        sysCreds.smtpPass = defaultFallback.smtpPass;
        sysCreds.apiKey = defaultFallback.apiKey;
      }
    }

    const configErr = validateTransportConfigSafe(
      {
        providerType: sysCreds.providerType,
        fromEmail: sysCreds.fromEmail,
        smtpHost: sysCreds.smtpHost,
        smtpPort: sysCreds.smtpPort,
        apiKey: sysCreds.apiKey,
      },
      Boolean(options?.strictSystemConfig)
    );
    if (configErr) {
      sysCreds.misconfiguredError = configErr;
    }
    return sysCreds;
  };

  const resolveEventDefaultIdentity = async (
    baseSystem: EmailSettingsResolved
  ): Promise<EmailSettingsResolved> => {
    const dbEventCfg = await getInternalEventDefaultEmailConfig().catch(() => null);
    const envEv = buildEnvEventDefaultOverrides();

    const effectiveFromEmail =
      dbEventCfg?.fromEmail?.trim() || envEv.fromEmail || baseSystem.fromEmail;
    const effectiveFromName =
      dbEventCfg?.fromName?.trim() || envEv.fromName || baseSystem.fromName;
    const effectiveReplyTo =
      dbEventCfg?.replyTo?.trim() || envEv.replyTo || baseSystem.replyTo || null;

    const hasOwnEventTransport = Boolean(
      dbEventCfg?.smtpHost?.trim() ||
        dbEventCfg?.apiKeyEncrypted ||
        envEv.smtpHost ||
        envEv.apiKey
    );

    if (!hasOwnEventTransport) {
      return {
        ...baseSystem,
        fromName: effectiveFromName,
        fromEmail: effectiveFromEmail,
        replyTo: effectiveReplyTo,
        fromDomain: effectiveFromEmail.split("@")[1] || baseSystem.fromDomain,
      };
    }

    const providerType = (
      dbEventCfg?.providerType ||
      envEv.providerType ||
      baseSystem.providerType
    ) as EmailProviderType;

    const evCreds: EmailSettingsResolved = {
      ...baseSystem,
      providerType,
      fromName: effectiveFromName,
      fromEmail: effectiveFromEmail,
      replyTo: effectiveReplyTo,
      fromDomain: effectiveFromEmail.split("@")[1] || "picity.vn",
      smtpHost: dbEventCfg?.smtpHost?.trim() || envEv.smtpHost || null,
      smtpPort: dbEventCfg?.smtpPort ?? envEv.smtpPort ?? 587,
      smtpUser: dbEventCfg?.smtpUser?.trim() || envEv.smtpUser || null,
      smtpPass: dbEventCfg?.smtpPassEncrypted
        ? decryptSecret(dbEventCfg.smtpPassEncrypted)
        : envEv.smtpPass,
      apiKey: dbEventCfg?.apiKeyEncrypted
        ? decryptSecret(dbEventCfg.apiKeyEncrypted)
        : envEv.apiKey,
      misconfiguredError: null,
    };

    const configErr = validateTransportConfigSafe(
      {
        providerType: evCreds.providerType,
        fromEmail: evCreds.fromEmail,
        smtpHost: evCreds.smtpHost,
        smtpPort: evCreds.smtpPort,
        apiKey: evCreds.apiKey,
      },
      Boolean(options?.strictSystemConfig)
    );
    if (configErr) {
      evCreds.misconfiguredError = configErr;
    }
    return evCreds;
  };

  // Strict rule C.1: SYSTEM_CRITICAL & SYSTEM_NOTICE ALWAYS use Identity 1 (SYSTEM), ignoring tenant settings (E-01)
  if (kind === "SYSTEM_CRITICAL" || kind === "SYSTEM_NOTICE") {
    const sysCreds = await resolveSystemIdentity();
    return {
      route: "SYSTEM",
      kind,
      identity: "SYSTEM_CRITICAL",
      credentials: sysCreds,
      from: {
        name: sysCreds.fromName,
        email: sysCreds.fromEmail,
        replyTo: sysCreds.replyTo || null,
      },
      fallbackReason: null,
      fallbackToSystem: true,
      customEmailStatus: "OFF",
      misconfiguredError: sysCreds.misconfiguredError || null,
    };
  }

  // In unit test without tenantId
  if (process.env.NODE_ENV === "test" && !tenantId && !options?.strictSystemConfig) {
    const baseSys = await resolveSystemIdentity();
    const evDef = await resolveEventDefaultIdentity(baseSys);
    return {
      route: "SYSTEM",
      kind: "EVENT",
      identity: "EVENT_DEFAULT",
      credentials: evDef,
      from: {
        name: evDef.fromName,
        email: evDef.fromEmail,
        replyTo: evDef.replyTo || null,
      },
      fallbackReason: null,
      fallbackToSystem: true,
      customEmailStatus: "OFF",
      misconfiguredError: evDef.misconfiguredError || null,
    };
  }

  let customEmailServerEnabled = true;
  if (tenantId) {
    const [tenantRow] = await db
      .select({ featureFlags: schema.tenants.featureFlags })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    if (tenantRow) {
      customEmailServerEnabled = resolveFeatureFlags(
        tenantRow.featureFlags
      ).customEmailServerEnabled;
    }
  }

  const getTenantRow = async () => {
    if (!tenantId) return null;
    const rows = await db
      .select()
      .from(schema.emailSettings)
      .where(
        and(
          eq(schema.emailSettings.tenantId, tenantId),
          eq(schema.emailSettings.scope, "TENANT")
        )
      )
      .limit(1);
    return rows[0] || null;
  };

  const baseSystem = await resolveSystemIdentity();
  const eventDefault = await resolveEventDefaultIdentity(baseSystem);
  const tenantRow = await getTenantRow();
  const tenantStatus = normalizeCustomEmailStatus((tenantRow as any)?.customEmailStatus);
  const tenantFallbackToSystem =
    typeof (tenantRow as any)?.fallbackToSystem === "boolean"
      ? (tenantRow as any).fallbackToSystem
      : emailPolicy.defaultFallbackToSystem;

  // 1. Check DOMAIN scope if eventDomainId provided (§10.6, §17.9, §18.7)
  if (eventDomainId && tenantId) {
    const [domainRow] = await db
      .select()
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.id, eventDomainId),
          eq(schema.eventDomains.tenantId, tenantId)
        )
      )
      .limit(1);

    if (domainRow && domainRow.status === "ACTIVE") {
      const domainSettings = await db
        .select()
        .from(schema.emailSettings)
        .where(
          and(
            eq(schema.emailSettings.tenantId, tenantId),
            eq(schema.emailSettings.scope, "DOMAIN"),
            eq(schema.emailSettings.eventDomainId, eventDomainId)
          )
        )
        .limit(1);

      if (domainSettings.length > 0) {
        const s = domainSettings[0];
        const fromDomain = (s.fromEmail.split("@")[1] || "").trim().toLowerCase();

        if (fromDomain && doesEmailDomainMatchCustomHost(fromDomain, domainRow.hostname)) {
          let dnsVerified = false;
          const useCache = !options?.dnsAdapter && !options?.forceFreshDnsCheck;
          const cached = useCache ? senderDnsVerificationCache.get(fromDomain) : undefined;

          if (cached && Date.now() - cached.checkedAt < SENDER_DNS_CACHE_TTL_MS) {
            dnsVerified = cached.verified;
          } else {
            const dnsResult = await verifyEmailSenderDomainDns(
              fromDomain,
              options?.dnsAdapter
            ).catch(() => ({ verified: false }));
            dnsVerified = Boolean(dnsResult.verified);
            if (!options?.dnsAdapter) {
              senderDnsVerificationCache.set(fromDomain, {
                verified: dnsVerified,
                checkedAt: Date.now(),
              });
            }
          }

          if (dnsVerified) {
            // Transport credential priority for verified DOMAIN:
            // DOMAIN row own credentials (if active) -> TENANT active credentials -> EVENT_DEFAULT / SYSTEM transport (§8.4 L638)
            let transportCreds: EmailSettingsResolved | null = null;
            if (hasCustomEmailCredentials(s) && customEmailServerEnabled) {
              transportCreds = materializeRowCredentials(s, "DOMAIN", "LEVEL_2", fromDomain);
            } else if (
              tenantRow &&
              customEmailServerEnabled &&
              hasCustomEmailCredentials(tenantRow) &&
              (tenantStatus === "ACTIVE" || options?.allowUnverifiedCustomPreview)
            ) {
              transportCreds = {
                ...materializeRowCredentials(tenantRow, "DOMAIN", "LEVEL_2", fromDomain),
                fromName: s.fromName,
                fromEmail: s.fromEmail,
                replyTo: s.replyTo,
                invitationSubject: s.invitationSubject,
                invitationBodyHtml: s.invitationBodyHtml,
                reminderSubject: s.reminderSubject,
                reminderBodyHtml: s.reminderBodyHtml,
                thankYouSubject: s.thankYouSubject,
                thankYouBodyHtml: s.thankYouBodyHtml,
              };
            } else if (
              eventDefault.providerType === "MOCK" ||
              hasCustomEmailCredentials({
                providerType: eventDefault.providerType,
                smtpHost: eventDefault.smtpHost,
                apiKey: eventDefault.apiKey,
              })
            ) {
              transportCreds = {
                ...eventDefault,
                id: s.id,
                tenantId: s.tenantId,
                fromName: s.fromName,
                fromEmail: s.fromEmail,
                replyTo: s.replyTo,
                level: "LEVEL_2",
                fromDomain,
                invitationSubject: s.invitationSubject,
                invitationBodyHtml: s.invitationBodyHtml,
                reminderSubject: s.reminderSubject,
                reminderBodyHtml: s.reminderBodyHtml,
                thankYouSubject: s.thankYouSubject,
                thankYouBodyHtml: s.thankYouBodyHtml,
                route: "DOMAIN",
                fallbackReason: null,
              };
            }

            if (transportCreds) {
              return {
                route: "DOMAIN",
                kind: "EVENT",
                identity: "DOMAIN_CUSTOM",
                credentials: transportCreds,
                from: {
                  name: transportCreds.fromName,
                  email: transportCreds.fromEmail,
                  replyTo: transportCreds.replyTo || null,
                },
                fallbackReason: null,
                fallbackToSystem: tenantFallbackToSystem,
                customEmailStatus: tenantStatus,
                misconfiguredError: transportCreds.misconfiguredError || null,
              };
            }
          }
        }
      }
    }
  }

  // 2. Check TENANT custom email server (C.2: ONLY when enabled AND ACTIVE, unless explicit test preview)
  if (tenantRow) {
    const hasCreds = hasCustomEmailCredentials(tenantRow);
    const statusAllowsTenantSend =
      tenantStatus === "ACTIVE" ||
      Boolean(options?.allowUnverifiedCustomPreview && hasCreds);

    if (customEmailServerEnabled && hasCreds && statusAllowsTenantSend) {
      const fromDomain = tenantRow.fromEmail.split("@")[1] || "picity.vn";
      const creds = materializeRowCredentials(tenantRow, "TENANT", "LEVEL_1", fromDomain, null);
      return {
        route: "TENANT",
        kind: "EVENT",
        identity: "TENANT_CUSTOM",
        credentials: creds,
        from: {
          name: creds.fromName,
          email: creds.fromEmail,
          replyTo: creds.replyTo || null,
        },
        fallbackReason: null,
        fallbackToSystem: tenantFallbackToSystem,
        customEmailStatus: tenantStatus,
        misconfiguredError: null,
      };
    }

    // Tenant does not have active custom mail server -> use Identity 2 (EVENT_DEFAULT)
    let fallbackReason: string | null = null;
    if (!customEmailServerEnabled) {
      fallbackReason = "CUSTOM_EMAIL_DISABLED_BY_SUPER_ADMIN";
    } else if (!hasCreds) {
      fallbackReason = "NO_CUSTOM_CREDENTIALS";
    } else if (tenantStatus === "DEGRADED") {
      fallbackReason = "CUSTOM_EMAIL_DEGRADED";
    } else if (tenantStatus === "UNVERIFIED") {
      fallbackReason = "CUSTOM_EMAIL_UNVERIFIED";
    } else {
      fallbackReason = "CUSTOM_EMAIL_OFF";
    }

    const mergedCreds: EmailSettingsResolved = {
      ...eventDefault,
      id: tenantRow.id,
      tenantId: tenantRow.tenantId,
      fromName: tenantRow.fromName || eventDefault.fromName,
      fromEmail: eventDefault.fromEmail,
      replyTo: tenantRow.replyTo || eventDefault.replyTo || null,
      level: "LEVEL_1",
      fromDomain: eventDefault.fromEmail.split("@")[1] || "picity.vn",
      invitationSubject: tenantRow.invitationSubject,
      invitationBodyHtml: tenantRow.invitationBodyHtml,
      reminderSubject: tenantRow.reminderSubject,
      reminderBodyHtml: tenantRow.reminderBodyHtml,
      thankYouSubject: tenantRow.thankYouSubject,
      thankYouBodyHtml: tenantRow.thankYouBodyHtml,
      route: "SYSTEM",
      fallbackReason,
      customEmailStatus: tenantStatus,
      fallbackToSystem: tenantFallbackToSystem,
    };

    return {
      route: "SYSTEM",
      kind: "EVENT",
      identity: "EVENT_DEFAULT",
      credentials: mergedCreds,
      from: {
        name: mergedCreds.fromName,
        email: mergedCreds.fromEmail,
        replyTo: mergedCreds.replyTo || null,
      },
      fallbackReason,
      fallbackToSystem: tenantFallbackToSystem,
      customEmailStatus: tenantStatus,
      misconfiguredError: mergedCreds.misconfiguredError || null,
    };
  }

  // 3. No TENANT row yet -> EVENT_DEFAULT / SYSTEM identity
  return {
    route: "SYSTEM",
    kind: "EVENT",
    identity: "EVENT_DEFAULT",
    credentials: eventDefault,
    from: {
      name: eventDefault.fromName,
      email: eventDefault.fromEmail,
      replyTo: eventDefault.replyTo || null,
    },
    fallbackReason: null,
    fallbackToSystem: emailPolicy.defaultFallbackToSystem,
    customEmailStatus: "OFF",
    misconfiguredError: eventDefault.misconfiguredError || null,
  };
}

/**
 * Compatibility wrapper preserving existing Phase 1 / Phase 2 callers while routing via resolveEmailRoute.
 */
export async function resolveEmailSettings(
  tenantId?: string | null,
  eventDomainId?: string | null,
  options?: {
    dnsAdapter?: DnsLookupAdapter;
    forceFreshDnsCheck?: boolean;
    kind?: EmailDeliveryKind;
    strictSystemConfig?: boolean;
    allowUnverifiedCustomPreview?: boolean;
  }
): Promise<EmailSettingsResolved> {
  const kind: EmailDeliveryKind =
    options?.kind || (tenantId ? "EVENT" : "SYSTEM_CRITICAL");
  const routed = await resolveEmailRoute(kind, tenantId, eventDomainId, options);
  return routed.credentials;
}

/**
 * Dispatches email using resolved provider adapter with strict SSRF/TLS/timeout safety (C.5).
 */
export async function sendEmailWithProvider(
  options: SendEmailOptions,
  settings: EmailSettingsResolved,
  runtimeOpts?: {
    dnsLookup?: SmtpDnsLookupFn;
    smtpTransportFactory?: SmtpTransportFactory;
    enforceSmtpSecurityInTests?: boolean;
  }
): Promise<SendEmailResult> {
  if (settings.misconfiguredError) {
    return {
      success: false,
      errorMessage: settings.misconfiguredError,
      errorCategory: "INVALID_CONFIG",
      provider: settings.providerType,
      fromDomain: settings.fromDomain,
    };
  }

  const provider = settings.providerType;
  const emailPolicy = await getEffectiveEmailPolicy().catch(() => DEFAULT_EMAIL_POLICY_SEED);
  const effectiveTimeoutMs = options.timeoutMs ?? emailPolicy.smtpTimeoutMs;
  const dispatchOptions: SendEmailOptions = { ...options, timeoutMs: effectiveTimeoutMs };

  if (
    provider === "MOCK" ||
    (process.env.NODE_ENV === "test" &&
      !runtimeOpts?.enforceSmtpSecurityInTests &&
      !runtimeOpts?.smtpTransportFactory &&
      !runtimeOpts?.dnsLookup)
  ) {
    return sendViaMock(dispatchOptions, settings.fromDomain);
  }

  switch (provider) {
    case "SMTP":
      if (!settings.smtpHost || !settings.smtpHost.trim()) {
        return {
          success: false,
          errorMessage: "Chưa cấu hình máy chủ gửi email (SMTP Host đang trống)",
          errorCategory: "INVALID_CONFIG",
          provider: "SMTP",
          fromDomain: settings.fromDomain,
        };
      }
      return sendViaSmtp(
        dispatchOptions,
        {
          host: settings.smtpHost,
          port: settings.smtpPort || 587,
          user: settings.smtpUser || undefined,
          pass: settings.smtpPass || undefined,
          timeoutMs: effectiveTimeoutMs,
          dnsLookup: runtimeOpts?.dnsLookup,
          transportFactory: runtimeOpts?.smtpTransportFactory,
        },
        settings.fromDomain
      );

    case "RESEND":
      if (!settings.apiKey) {
        return {
          success: false,
          errorMessage: "Thiếu Resend API key",
          errorCategory: "INVALID_CONFIG",
          provider: "RESEND",
          fromDomain: settings.fromDomain,
        };
      }
      return sendViaResend(dispatchOptions, settings.apiKey, settings.fromDomain);

    case "SENDGRID":
      if (!settings.apiKey) {
        return {
          success: false,
          errorMessage: "Thiếu SendGrid API key",
          errorCategory: "INVALID_CONFIG",
          provider: "SENDGRID",
          fromDomain: settings.fromDomain,
        };
      }
      return sendViaSendGrid(dispatchOptions, settings.apiKey, settings.fromDomain);

    case "SES":
      return sendViaSes(
        dispatchOptions,
        {
          smtpHost: settings.smtpHost || undefined,
          smtpPort: settings.smtpPort || undefined,
          smtpUser: settings.smtpUser || undefined,
          smtpPass: settings.smtpPass || undefined,
          timeoutMs: effectiveTimeoutMs,
          dnsLookup: runtimeOpts?.dnsLookup,
          transportFactory: runtimeOpts?.smtpTransportFactory,
        },
        settings.fromDomain
      );

    case "BREVO":
      return sendViaBrevo(dispatchOptions, settings.apiKey || "", settings.fromDomain);

    default:
      return {
        success: false,
        errorMessage: `Nhà cung cấp gửi email không được hỗ trợ: ${provider}`,
        errorCategory: "INVALID_CONFIG",
        provider,
        fromDomain: settings.fromDomain,
      };
  }
}

/**
 * Verifies a custom/system email configuration connectivity cleanly without sending email (C.5 / C.11).
 */
export async function verifyEmailTransportHealth(
  settings: EmailSettingsResolved,
  runtimeOpts?: {
    dnsLookup?: SmtpDnsLookupFn;
    smtpTransportFactory?: SmtpTransportFactory;
  }
): Promise<{ success: boolean; errorMessage?: string }> {
  if (settings.misconfiguredError) {
    return { success: false, errorMessage: settings.misconfiguredError };
  }
  if (settings.providerType === "MOCK") {
    return {
      success: false,
      errorMessage: "Chưa cấu hình nhà cung cấp email thật cho môi trường vận hành.",
    };
  }
  if (settings.providerType === "SMTP" || settings.providerType === "SES") {
    let host = settings.smtpHost || "";
    if (settings.providerType === "SES") {
      try {
        host = validateSesEndpoint(settings.smtpHost);
      } catch (err: any) {
        return { success: false, errorMessage: err?.message || "Cấu hình SES không hợp lệ" };
      }
    }
    const emailPolicy = await getEffectiveEmailPolicy().catch(() => DEFAULT_EMAIL_POLICY_SEED);
    return await verifySmtpConnection({
      host,
      port: settings.smtpPort || (settings.providerType === "SES" ? 465 : 587),
      user: settings.smtpUser || undefined,
      pass: settings.smtpPass || undefined,
      timeoutMs: emailPolicy.smtpTimeoutMs,
      dnsLookup: runtimeOpts?.dnsLookup,
      transportFactory: runtimeOpts?.smtpTransportFactory,
    });
  }

  if (!settings.apiKey || !settings.apiKey.trim()) {
    return {
      success: false,
      errorMessage: `Thiếu khoá kết nối cho ${settings.providerType}`,
    };
  }

  return { success: true };
}

/**
 * Validates SMTP host + port + public DNS target on save (E-05, E-06, E-07).
 */
export async function assertSafeEmailServerConfigInput(
  input: {
    providerType?: string | null;
    smtpHost?: string | null;
    smtpPort?: number | null;
  },
  dnsLookup?: SmtpDnsLookupFn
): Promise<void> {
  const provider = String(input.providerType || "SMTP").toUpperCase();
  if (provider === "SES") {
    validateSesEndpoint(input.smtpHost);
    validateAllowedSmtpPort(input.smtpPort ?? 465);
    return;
  }
  if (provider === "SMTP" && input.smtpHost !== undefined && input.smtpHost !== null && input.smtpHost.trim()) {
    try {
      await resolveSafePublicSmtpEndpoint(input.smtpHost, input.smtpPort ?? 587, {
        dnsLookup,
      });
    } catch (err: any) {
      if (err instanceof SmtpSecurityError) throw err;
      throw new SmtpSecurityError(
        err?.message || "Cấu hình máy chủ gửi email không an toàn",
        "INVALID_SMTP_HOST"
      );
    }
  } else if (provider === "SMTP" && input.smtpPort !== undefined && input.smtpPort !== null) {
    validateAllowedSmtpPort(input.smtpPort);
  }
}

/**
 * High-level function to send an email for a registration and record into email_logs (§8.4).
 */
export async function sendRegistrationEmail(params: {
  registrationId: string;
  type: EmailType;
  sentBy?: "SYSTEM" | "ADMIN" | "USER_SELF";
  reminderOffsetHours?: number;
  rejectionReason?: string;
  customCardBuffer?: Buffer;
  emailLogId?: string;
}): Promise<{
  success: boolean;
  emailLogId: string;
  errorMessage?: string;
  messageId?: string;
}> {
  const {
    registrationId,
    type,
    sentBy = "SYSTEM",
    reminderOffsetHours,
    rejectionReason,
    customCardBuffer,
    emailLogId,
  } = params;

  const regList = await db
    .select()
    .from(schema.registrations)
    .where(eq(schema.registrations.id, registrationId))
    .limit(1);

  if (regList.length === 0) {
    throw new Error(`Registration not found: ${registrationId}`);
  }
  const reg = regList[0];

  const eventList = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, reg.eventId))
    .limit(1);

  if (eventList.length === 0) {
    throw new Error(`Event not found for registration: ${reg.eventId}`);
  }
  const event = eventList[0];

  const agencyList = await db
    .select()
    .from(schema.agencies)
    .where(eq(schema.agencies.id, reg.agencyId))
    .limit(1);
  const agencyName = agencyList[0]?.name || "Khách mời";

  let attendeeTypeName = "Khách";
  if (reg.attendeeTypeId) {
    const atList = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.id, reg.attendeeTypeId))
      .limit(1);
    if (atList[0]) attendeeTypeName = atList[0].name;
  }

  let timeSlotLabel: string | undefined;
  if (reg.timeSlotId) {
    const slotList = await db
      .select()
      .from(schema.eventTimeSlots)
      .where(eq(schema.eventTimeSlots.id, reg.timeSlotId))
      .limit(1);
    if (slotList[0]) timeSlotLabel = slotList[0].label;
  }

  // 3. Resolve effective event domain & single authoritative email route (C.1, C.2)
  const effectiveDomain = await getEffectiveEventDomainInfo(event.id, event.slug);
  const routed = await resolveEmailRoute(
    "EVENT",
    reg.tenantId,
    effectiveDomain.activePrimaryDomainId
  );
  const emailSettings = routed.credentials;

  const landingCfg =
    event.landingConfig && typeof event.landingConfig === "object"
      ? (event.landingConfig as Record<string, any>)
      : {};
  const explicitMapUrl =
    typeof landingCfg.mapUrl === "string" && /^https?:\/\//i.test(landingCfg.mapUrl.trim())
      ? landingCfg.mapUrl.trim()
      : typeof landingCfg.mapEmbedUrl === "string" &&
          /^https?:\/\//i.test(landingCfg.mapEmbedUrl.trim()) &&
          !landingCfg.mapEmbedUrl.includes("/maps/embed")
        ? landingCfg.mapEmbedUrl.trim()
        : null;
  const mapUrl = buildDefaultMapUrl(event.location, explicitMapUrl);

  let hotline =
    (typeof landingCfg.hotline === "string" && landingCfg.hotline.trim()) ||
    (typeof landingCfg.footerContact === "string" && landingCfg.footerContact.trim()) ||
    "";
  if (!hotline) {
    const [tenantContact] = await db
      .select({ contactPhone: schema.tenants.contactPhone })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, reg.tenantId))
      .limit(1);
    hotline = tenantContact?.contactPhone?.trim() || emailSettings.replyTo || "";
  }

  const ticketUrl = `${effectiveDomain.baseUrl}/t/${reg.ticketCode || ""}`;
  const startDate = new Date(event.startsAt);
  const eventDateTime = startDate.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const vars: TemplateVariables = {
    fullName: reg.fullName,
    eventName: event.name,
    eventDateTime,
    eventLocation: event.location,
    mapUrl: mapUrl || undefined,
    hotline: hotline || undefined,
    ticketCode: reg.ticketCode || "",
    ticketUrl,
    agencyName,
    attendeeTypeName,
    timeSlotLabel,
    plannedGuestCount: reg.plannedGuestCount,
    offsetHours: reminderOffsetHours,
    rejectionReason,
  };

  const logType: "INVITATION" | "REMINDER" | "THANK_YOU" =
    type === "REJECTION" ? "THANK_YOU" : type;

  let activeLogId: string | undefined;
  if (emailLogId) {
    const existingLog = await db
      .select({ id: schema.emailLogs.id, status: schema.emailLogs.status })
      .from(schema.emailLogs)
      .where(eq(schema.emailLogs.id, emailLogId))
      .limit(1);
    if (existingLog[0] && existingLog[0].status === "QUEUED") {
      activeLogId = existingLog[0].id;
    }
  }

  let emailPayload: {
    subject: string;
    html: string;
    text: string;
    attachments: EmailAttachment[];
  };

  if (type === "INVITATION") {
    let cardBuffer = customCardBuffer;
    if (!cardBuffer && reg.ticketCode && reg.ticketSignature) {
      try {
        const renderResult = await renderRegistrationInvitationCard({
          registration: reg,
          event,
          agencyName,
          attendeeTypeName,
          timeSlotLabel: timeSlotLabel || undefined,
          effectiveBaseUrl: effectiveDomain.baseUrl,
          upload: false,
        });
        cardBuffer = renderResult.buffer;
      } catch (err: any) {
        console.error("Failed to render ticket card for email:", err);
      }
    }

    if (!cardBuffer) {
      const errorMsg = "Missing mandatory invitation card attachment (Thiep-moi-<ticketCode>.png)";
      const failedSubject = `Thiệp mời: ${event.name} — Mã vé ${reg.ticketCode || ""}`;
      const nowIso = new Date().toISOString();

      if (activeLogId) {
        await db
          .update(schema.emailLogs)
          .set({
            fromDomain: emailSettings.fromDomain,
            route: routed.route,
            fallbackReason: routed.fallbackReason,
            subject: failedSubject,
            status: "FAILED",
            errorMessage: errorMsg,
            sentAt: nowIso,
            updatedAt: nowIso,
          })
          .where(eq(schema.emailLogs.id, activeLogId));

        return {
          success: false,
          emailLogId: activeLogId,
          errorMessage: errorMsg,
        };
      }

      const insertedLogs = await db
        .insert(schema.emailLogs)
        .values({
          tenantId: reg.tenantId,
          registrationId: reg.id,
          eventId: reg.eventId,
          type: "INVITATION",
          toEmail: reg.email,
          fromDomain: emailSettings.fromDomain,
          route: routed.route,
          fallbackReason: routed.fallbackReason,
          subject: failedSubject,
          status: "FAILED",
          errorMessage: errorMsg,
          sentBy,
          sentAt: nowIso,
        })
        .returning();

      return {
        success: false,
        emailLogId: insertedLogs[0].id,
        errorMessage: errorMsg,
      };
    }

    emailPayload = composeInvitationEmail(
      vars,
      cardBuffer,
      emailSettings.invitationSubject,
      emailSettings.invitationBodyHtml || undefined
    );
  } else if (type === "REMINDER") {
    emailPayload = composeReminderEmail(
      vars,
      customCardBuffer,
      emailSettings.reminderSubject,
      emailSettings.reminderBodyHtml || undefined
    );
  } else if (type === "REJECTION") {
    const rejectionData = composeRejectionEmail(vars);
    emailPayload = {
      ...rejectionData,
      attachments: [],
    };
  } else {
    const subject = emailSettings.thankYouSubject
      ? renderTemplate(emailSettings.thankYouSubject, vars)
      : `Cảm ơn bạn đã tham dự: ${event.name}`;
    const html = emailSettings.thankYouBodyHtml
      ? renderTemplate(emailSettings.thankYouBodyHtml, vars)
      : `<p>Kính gửi ${escapeHtml(reg.fullName)}, cảm ơn Quý khách đã tham dự sự kiện ${escapeHtml(event.name)}.</p>`;
    const text = `Kính gửi ${reg.fullName}, cảm ơn Quý khách đã tham dự sự kiện ${event.name}.`;
    emailPayload = { subject, html, text, attachments: [] };
  }

  if (!activeLogId) {
    const [queuedRow] = await db
      .insert(schema.emailLogs)
      .values({
        tenantId: reg.tenantId,
        registrationId: reg.id,
        eventId: reg.eventId,
        type: logType,
        toEmail: reg.email,
        fromDomain: emailSettings.fromDomain,
        route: routed.route,
        fallbackReason: routed.fallbackReason,
        subject: emailPayload.subject,
        status: "QUEUED",
        sentBy,
        reminderOffsetHours: reminderOffsetHours || null,
      })
      .returning({ id: schema.emailLogs.id });
    activeLogId = queuedRow.id;
  }

  const sendResult = await sendEmailWithProvider(
    {
      to: reg.email,
      fromName: emailSettings.fromName,
      fromEmail: emailSettings.fromEmail,
      replyTo: emailSettings.replyTo || undefined,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text,
      attachments: emailPayload.attachments,
    },
    emailSettings
  );

  const completedAt = new Date().toISOString();
  await db
    .update(schema.emailLogs)
    .set({
      fromDomain: sendResult.fromDomain,
      route: routed.route,
      fallbackReason: routed.fallbackReason,
      subject: emailPayload.subject,
      status: sendResult.success ? "SENT" : "FAILED",
      providerMessageId: sendResult.messageId || null,
      errorMessage: sendResult.errorMessage || null,
      sentAt: completedAt,
      updatedAt: completedAt,
    })
    .where(eq(schema.emailLogs.id, activeLogId));

  return {
    success: sendResult.success,
    emailLogId: activeLogId,
    messageId: sendResult.messageId,
    errorMessage: sendResult.errorMessage,
  };
}
