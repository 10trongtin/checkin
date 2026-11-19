import crypto from "node:crypto";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, ne } from "drizzle-orm";
import { encryptSecret } from "@/lib/crypto/encryption";
import { logAudit } from "@/lib/audit/log";
import {
  assertSafeEmailServerConfigInput,
  clearSenderDnsVerificationCache,
  doesEmailDomainMatchCustomHost,
  hasCustomEmailCredentials,
  resolveEmailRoute,
  sendEmailWithProvider,
} from "@/lib/email/service";
import type { CustomEmailStatus, EmailProviderType } from "@/lib/email/types";
import type { SmtpDnsLookupFn } from "@/lib/email/providers/smtp-security";
import type { SmtpTransportFactory } from "@/lib/email/providers/smtp";
import { buildDefaultMapUrl, composeInvitationEmail, escapeHtml } from "@/lib/email/composer";
import {
  extractBlockedNamesFromPolicy,
  sanitizeEmailTemplateHtml,
  validateSenderDisplayName,
} from "@/lib/email/sanitizer";
import { renderInvitationCard } from "@/lib/ticket/render";
import {
  resolveCardBrandOverride,
  resolveEventTemplateSelection,
  resolveImageAsDataUrl,
} from "@/lib/ticket/render-service";
import { signTicket } from "@/lib/ticket/crypto";
import { EventInvitationConfig, normalizeCustomInvitationLayout } from "@/lib/templates";
import {
  type DnsLookupAdapter,
  extractRootDomain,
  getEffectiveEventDomainInfo,
  verifyEmailSenderDomainDns,
} from "@/lib/saas/domains";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { checkPersistentRateLimit } from "@/lib/security/db-rate-limit";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import {
  DEFAULT_EMAIL_POLICY_SEED,
  getEffectiveEmailPolicy,
} from "@/lib/super/system-settings";
import {
  type PasswordVerifierFn,
  verifyAdminReauthForEmailChange,
} from "./email-reauth";

export interface EmailProviderPreset {
  key: string;
  label: string;
  providerType: "SMTP" | "BREVO" | "RESEND" | "SENDGRID" | "SES";
  smtpHost?: string;
  smtpPort?: number;
  hint: string;
}

export const CUSTOM_EMAIL_PRESETS: EmailProviderPreset[] = [
  {
    key: "GMAIL_WORKSPACE",
    label: "Google Workspace (Gmail công ty)",
    providerType: "SMTP",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    hint: "Dùng Mật khẩu ứng dụng (App Password) của tài khoản Google Workspace.",
  },
  {
    key: "MICROSOFT_365",
    label: "Microsoft 365 / Outlook doanh nghiệp",
    providerType: "SMTP",
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    hint: "Bật Authenticated SMTP trong Microsoft 365 Admin Center.",
  },
  {
    key: "ZOHO",
    label: "Zoho Mail",
    providerType: "SMTP",
    smtpHost: "smtp.zoho.com",
    smtpPort: 465,
    hint: "Dùng App Password Zoho Mail với cổng bảo mật 465.",
  },
  {
    key: "BREVO",
    label: "Brevo",
    providerType: "BREVO",
    hint: "Nhập API key từ tài khoản Brevo của tổ chức.",
  },
  {
    key: "RESEND",
    label: "Resend",
    providerType: "RESEND",
    hint: "Nhập API key từ tài khoản Resend đã xác thực tên miền gửi.",
  },
  {
    key: "SENDGRID",
    label: "SendGrid",
    providerType: "SENDGRID",
    hint: "Nhập API key có quyền Mail Send từ SendGrid.",
  },
  {
    key: "SES",
    label: "Amazon SES",
    providerType: "SES",
    smtpHost: "email-smtp.ap-southeast-1.amazonaws.com",
    smtpPort: 465,
    hint: "Chọn máy chủ SES theo vùng hợp lệ và thông tin SMTP SES.",
  },
  {
    key: "CUSTOM_SMTP",
    label: "Tự nhập máy chủ gửi thư riêng",
    providerType: "SMTP",
    smtpPort: 587,
    hint: "Chỉ hỗ trợ cổng bảo mật 465, 587 hoặc 2525 có mã hoá TLS/STARTTLS.",
  },
];

export interface DomainEmailDnsRecord {
  key: "SPF" | "DKIM" | "DMARC";
  label: string;
  type: "TXT" | "CNAME";
  host: string;
  recommendedValue: string;
  verified: boolean;
}

export interface DomainEmailConfigView {
  eventDomainId: string;
  eventId: string;
  eventName: string;
  hostname: string;
  domainStatus: string;
  configured: boolean;
  emailSettingsId: string | null;
  fromName: string | null;
  fromEmail: string | null;
  replyTo: string | null;
  senderDomain: string;
  level2Ready: boolean;
  statusMessage: string;
  dnsRecords: DomainEmailDnsRecord[];
  dnsDetails?: {
    spfOk: boolean;
    dkimOk: boolean;
    dmarcOk: boolean;
    missing: string[];
  };
}

export interface AdminEmailSettingsView {
  id: string;
  scope: string;
  providerType: string;
  level: 1 | 2;
  levelName: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  hasSmtpPass: boolean;
  hasApiKey: boolean;
  invitationSubject: string;
  invitationBodyHtml: string;
  reminderSubject: string;
  reminderBodyHtml: string;
  thankYouSubject: string | null;
  thankYouBodyHtml: string | null;
  customEmailServerEnabled: boolean;
  hasTenantCredentials: boolean;
  systemFallbackActive: boolean;
  effectiveFromEmail: string;
  customEmailStatus: CustomEmailStatus;
  customEmailStatusLabel: string;
  customEmailVerifiedAt: string | null;
  customEmailFailStreak: number;
  customEmailLastErrorAt: string | null;
  fallbackToSystem: boolean;
  emailSendingEnabled?: boolean;
  queuedFallbackPendingCount?: number;
  quotaDeferredCount?: number;
  dailyEventQuotaUsed?: number | null;
  dailyEventQuotaLimit?: number | null;
  domainEmailConfigs: DomainEmailConfigView[];
  previewDnsRecords: DomainEmailDnsRecord[];
}

export interface UpdateEmailSettingsInput {
  providerType?: "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO";
  fromName?: string;
  fromEmail?: string;
  replyTo?: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpPass?: string;
  apiKey?: string;
  fallbackToSystem?: boolean;
  customEmailModeEnabled?: boolean; // explicit OFF toggle -> sets customEmailStatus = "OFF"
  currentPassword?: string;
  totpCode?: string;
  invitationSubject?: string;
  invitationBodyHtml?: string;
  reminderSubject?: string;
  reminderBodyHtml?: string;
  thankYouSubject?: string | null;
  thankYouBodyHtml?: string | null;
  eventDomainId?: string;
  removeDomainEmailId?: string;
}

export interface UpdateEmailSettingsOptions {
  requireReauth?: boolean;
  ip?: string | null;
  dnsLookup?: SmtpDnsLookupFn;
  passwordVerifier?: PasswordVerifierFn;
  notifyAdmins?: boolean;
}

export function buildBuyerEmailStatusLabel(params: {
  customEmailServerEnabled: boolean;
  hasTenantCredentials: boolean;
  customEmailStatus: CustomEmailStatus;
  customEmailVerifiedAt?: string | null;
}): string {
  if (!params.customEmailServerEnabled || params.customEmailStatus === "OFF" || !params.hasTenantCredentials) {
    return "Đang gửi bằng email hệ thống";
  }
  if (params.customEmailStatus === "ACTIVE") {
    const timeLabel = params.customEmailVerifiedAt
      ? formatVietnamTimestamp(params.customEmailVerifiedAt)
      : "vừa xong";
    return `Đang gửi bằng email của bạn (đã kiểm tra lúc ${timeLabel})`;
  }
  if (params.customEmailStatus === "DEGRADED") {
    return "Email của bạn gặp lỗi — đang tự gửi qua hệ thống";
  }
  return "Chưa kiểm tra xong";
}

export function buildEmailDnsInstructions(
  senderDomain: string,
  check?: { spfOk: boolean; dkimOk: boolean; dmarcOk: boolean }
): DomainEmailDnsRecord[] {
  const cleanDomain = senderDomain.trim().toLowerCase() || "ten-mien-cua-ban.vn";
  return [
    {
      key: "SPF",
      label: "Dòng 1 — Cho phép hệ thống gửi thư thay mặt tên miền",
      type: "TXT",
      host: cleanDomain,
      recommendedValue: "v=spf1 include:spf.brevo.com include:_spf.resend.com ~all",
      verified: Boolean(check?.spfOk),
    },
    {
      key: "DKIM",
      label: "Dòng 2 — Chữ ký xác thực chống giả mạo người gửi",
      type: "TXT",
      host: `mail._domainkey.${cleanDomain}`,
      recommendedValue:
        "(Lấy đúng cặp Tên/Giá trị khóa xác thực từ dashboard Brevo/Resend của tài khoản đang gửi; hoặc liên hệ quản trị nền tảng nếu đang dùng máy chủ gửi thư chung)",
      verified: Boolean(check?.dkimOk),
    },
    {
      key: "DMARC",
      label: "Dòng 3 — Bảo vệ tên miền không bị đánh dấu thư rác",
      type: "TXT",
      host: `_dmarc.${cleanDomain}`,
      recommendedValue: `v=DMARC1; p=none; rua=mailto:dmarc@${cleanDomain}`,
      verified: Boolean(check?.dmarcOk),
    },
  ];
}

function computeMissingDnsRecords(check: {
  spfOk: boolean;
  dkimOk: boolean;
  dmarcOk: boolean;
}): string[] {
  const missing: string[] = [];
  if (!check.spfOk) missing.push("SPF");
  if (!check.dkimOk) missing.push("DKIM");
  if (!check.dmarcOk) missing.push("DMARC");
  return missing;
}

function getRootSenderDomainFromHost(hostname: string): string {
  return extractRootDomain(hostname);
}

async function notifyAllTenantAdminsOfEmailChange(params: {
  tenantId: string;
  actorUserId: string;
  changedFields: string[];
}) {
  const [tenantRow, admins] = await Promise.all([
    db
      .select({ name: schema.tenants.name })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, params.tenantId))
      .limit(1)
      .then((r) => r[0] || null),
    db
      .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.tenantId, params.tenantId),
          eq(schema.users.role, "ADMIN"),
          eq(schema.users.isActive, true)
        )
      ),
  ]);

  if (admins.length === 0) return;

  const routed = await resolveEmailRoute("SYSTEM_NOTICE", null, null);
  const nowIso = new Date().toISOString();
  const vnTime = formatVietnamTimestamp(nowIso);
  const orgName = tenantRow?.name || "Tổ chức của bạn";
  const subject = `[Thông báo bảo mật] Cấu hình email riêng vừa được thay đổi — ${orgName}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#0f172a">
    <h2 style="color:#0A2969;margin-top:0">Thông báo thay đổi cấu hình email riêng</h2>
    <p>Cấu hình email riêng của <strong>${escapeHtml(orgName)}</strong> vừa được đổi lúc <strong>${escapeHtml(vnTime)}</strong>.</p>
    <p>Nếu không phải bạn thực hiện thao tác này, hãy đổi mật khẩu ngay và kiểm tra lại tài khoản quản trị.</p>
  </div>`;
  const text = `Cấu hình email riêng của ${orgName} vừa được đổi lúc ${vnTime}, nếu không phải bạn hãy đổi mật khẩu ngay.`;

  for (const admin of admins) {
    if (!admin.email) continue;
    const recipient = admin.email.trim().toLowerCase();
    const res = await sendEmailWithProvider(
      {
        to: recipient,
        fromName: routed.from.name,
        fromEmail: routed.from.email,
        replyTo: routed.from.replyTo || undefined,
        subject,
        html,
        text,
      },
      routed.credentials
    ).catch((err: any) => ({
      success: false,
      errorMessage: err?.message || "Lỗi gửi thông báo bảo mật",
      provider: routed.credentials.providerType,
      fromDomain: routed.credentials.fromDomain,
    }));

    const sentAtIso = new Date().toISOString();
    await db
      .insert(schema.systemEmailLogs)
      .values({
        scope: "SYSTEM",
        kind: "NOTICE",
        route: "SYSTEM",
        tenantId: params.tenantId,
        template: "CUSTOM_EMAIL_SETTINGS_CHANGED",
        toEmail: recipient,
        status: res.success ? "SENT" : "FAILED",
        sentAt: res.success ? sentAtIso : null,
        error: res.success ? null : res.errorMessage || "Lỗi gửi thông báo",
        idempotencyKey: `email-change-notice:${params.tenantId}:${admin.id}:${crypto.randomUUID()}`,
        createdAt: sentAtIso,
      })
      .catch(() => {});
  }
}

/**
 * Gets or creates tenant email settings (§10.5, §10.6, API #15).
 */
export async function getTenantEmailSettings(
  tenantId: string,
  options?: { checkDns?: boolean; dnsAdapter?: DnsLookupAdapter }
): Promise<AdminEmailSettingsView> {
  const emailPolicy = await getEffectiveEmailPolicy().catch(() => DEFAULT_EMAIL_POLICY_SEED);

  const list = await db
    .select()
    .from(schema.emailSettings)
    .where(
      and(
        eq(schema.emailSettings.tenantId, tenantId),
        eq(schema.emailSettings.scope, "TENANT")
      )
    )
    .limit(1);

  let record = list[0];
  if (!record) {
    const [created] = await db
      .insert(schema.emailSettings)
      .values({
        tenantId,
        scope: "TENANT",
        providerType: "SMTP",
        fromName: "Ban Tổ Chức Picity",
        fromEmail: "ve-moi@picity.vn",
        replyTo: "hotro@picity.vn",
        customEmailStatus: "OFF",
        fallbackToSystem: emailPolicy.defaultFallbackToSystem,
        invitationSubject: "Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}",
        invitationBodyHtml:
          "<p>Ban tổ chức trân trọng kính mời Quý khách tham dự sự kiện <strong>{{eventName}}</strong>.</p>",
        reminderSubject: "Nhắc lịch: {{eventName}} — Sắp diễn ra",
        reminderBodyHtml:
          "<p>Kính gửi Quý khách, sự kiện <strong>{{eventName}}</strong> sẽ diễn ra trong thời gian sắp tới.</p>",
      })
      .returning();
    record = created;
  }

  const customDomains = await db
    .select({
      id: schema.eventDomains.id,
      eventId: schema.eventDomains.eventId,
      hostname: schema.eventDomains.hostname,
      status: schema.eventDomains.status,
      eventName: schema.events.name,
    })
    .from(schema.eventDomains)
    .innerJoin(schema.events, eq(schema.eventDomains.eventId, schema.events.id))
    .where(
      and(
        eq(schema.eventDomains.tenantId, tenantId),
        ne(schema.eventDomains.status, "DISABLED")
      )
    );

  const domainEmailRows = await db
    .select()
    .from(schema.emailSettings)
    .where(
      and(
        eq(schema.emailSettings.tenantId, tenantId),
        eq(schema.emailSettings.scope, "DOMAIN")
      )
    );

  const domainEmailByDomainId = new Map<string, (typeof domainEmailRows)[number]>();
  for (const row of domainEmailRows) {
    if (row.eventDomainId) {
      domainEmailByDomainId.set(row.eventDomainId, row);
    }
  }

  const domainEmailConfigs: DomainEmailConfigView[] = [];
  let hasVerifiedLevel2 = false;

  for (const dom of customDomains) {
    const saved = domainEmailByDomainId.get(dom.id);
    const senderDomain = saved?.fromEmail
      ? (saved.fromEmail.split("@")[1] || "").trim().toLowerCase()
      : getRootSenderDomainFromHost(dom.hostname);

    let dnsCheck:
      | { verified: boolean; spfOk: boolean; dkimOk: boolean; dmarcOk: boolean; missing: string[] }
      | undefined;
    if (options?.checkDns && senderDomain) {
      const checkRes = await verifyEmailSenderDomainDns(
        senderDomain,
        options.dnsAdapter
      ).catch(() => ({
        domain: senderDomain,
        verified: false,
        spfOk: false,
        dkimOk: false,
        dmarcOk: false,
      }));
      dnsCheck = {
        verified: checkRes.verified,
        spfOk: checkRes.spfOk,
        dkimOk: checkRes.dkimOk,
        dmarcOk: checkRes.dmarcOk,
        missing: computeMissingDnsRecords(checkRes),
      };
    }

    const level2Ready = Boolean(
      dom.status === "ACTIVE" && saved && dnsCheck?.verified
    );
    if (level2Ready) {
      hasVerifiedLevel2 = true;
    }

    const statusMessage = level2Ready
      ? "Email đã sẵn sàng, hạn chế vào thư rác"
      : "Email đang gửi từ địa chỉ mặc định để tránh vào thư rác";

    domainEmailConfigs.push({
      eventDomainId: dom.id,
      eventId: dom.eventId,
      eventName: dom.eventName,
      hostname: dom.hostname,
      domainStatus: dom.status,
      configured: Boolean(saved),
      emailSettingsId: saved?.id || null,
      fromName: saved?.fromName || null,
      fromEmail: saved?.fromEmail || null,
      replyTo: saved?.replyTo || null,
      senderDomain,
      level2Ready,
      statusMessage,
      dnsRecords: buildEmailDnsInstructions(senderDomain, dnsCheck),
      dnsDetails: dnsCheck,
    });
  }

  const level: 1 | 2 = hasVerifiedLevel2 ? 2 : 1;
  const levelName =
    level === 2
      ? "Mức 2 — Gửi từ tên miền riêng đã xác thực"
      : "Mức 1 — Gửi từ địa chỉ mặc định của hệ thống";

  const { featureFlags, planKey, billingStatus } = await getTenantPlanLimits(tenantId);
  const hasTenantCredentials = hasCustomEmailCredentials(record);
  const routedPreview = await resolveEmailRoute("EVENT", tenantId, null, {
    dnsAdapter: options?.dnsAdapter,
  }).catch(() => null);

  let queuedFallbackPendingCount = 0;
  let quotaDeferredCount = 0;
  let dailyEventQuotaUsed: number | null = null;
  let dailyEventQuotaLimit: number | null = null;

  try {
    const queuedJobs = await db
      .select({ lastError: schema.jobs.lastError })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.tenantId, tenantId), eq(schema.jobs.status, "QUEUED")));
    for (const j of queuedJobs) {
      if (j.lastError === "EMAIL_CUSTOM_PENDING_NO_FALLBACK") queuedFallbackPendingCount += 1;
      if (j.lastError === "EVENT_DAILY_QUOTA_DEFERRED") quotaDeferredCount += 1;
    }

    if (emailPolicy.eventDailyQuotaEnabled) {
      const effectiveTier =
        billingStatus === "TRIAL"
          ? "TRIAL"
          : billingStatus === "FREE"
            ? "FREE"
            : String(planKey || "STANDARD").toUpperCase();
      dailyEventQuotaLimit = emailPolicy.eventDailyQuotasByPlan[effectiveTier] ?? null;

      // Count today's VN non-custom system EVENT deliveries cleanly
      const vnDayStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const startOfVnDayIso = new Date(`${vnDayStr}T00:00:00+07:00`).toISOString();
      const todayLogs = await db
        .select({
          route: schema.emailLogs.route,
          status: schema.emailLogs.status,
          createdAt: schema.emailLogs.createdAt,
        })
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.tenantId, tenantId));
      dailyEventQuotaUsed = todayLogs.filter(
        (l) =>
          (l.route === "SYSTEM" || l.route === "FALLBACK") &&
          (l.status === "SENT" || l.status === "UNKNOWN") &&
          String(l.createdAt || "") >= startOfVnDayIso
      ).length;
    }
  } catch {
    // Keep non-fatal if test DB mock omits jobs/emailLogs details
  }

  const customEmailStatus = (record.customEmailStatus || "OFF") as CustomEmailStatus;
  const systemFallbackActive =
    !featureFlags.customEmailServerEnabled ||
    !hasTenantCredentials ||
    customEmailStatus !== "ACTIVE";
  const effectiveFromEmail = routedPreview?.from.email || record.fromEmail;

  const customEmailStatusLabel = buildBuyerEmailStatusLabel({
    customEmailServerEnabled: featureFlags.customEmailServerEnabled,
    hasTenantCredentials,
    customEmailStatus,
    customEmailVerifiedAt: record.customEmailVerifiedAt,
  });

  return {
    id: record.id,
    scope: record.scope,
    providerType: record.providerType,
    level,
    levelName,
    fromName: record.fromName,
    fromEmail: record.fromEmail,
    replyTo: record.replyTo,
    smtpHost: record.smtpHost,
    smtpPort: record.smtpPort,
    smtpUser: record.smtpUser,
    hasSmtpPass: Boolean(record.smtpPassEncrypted),
    hasApiKey: Boolean(record.apiKeyEncrypted),
    invitationSubject: record.invitationSubject,
    invitationBodyHtml: record.invitationBodyHtml,
    reminderSubject: record.reminderSubject,
    reminderBodyHtml: record.reminderBodyHtml,
    thankYouSubject: record.thankYouSubject,
    thankYouBodyHtml: record.thankYouBodyHtml,
    customEmailServerEnabled: featureFlags.customEmailServerEnabled,
    emailSendingEnabled: featureFlags.emailSendingEnabled,
    queuedFallbackPendingCount,
    quotaDeferredCount,
    dailyEventQuotaUsed,
    dailyEventQuotaLimit,
    hasTenantCredentials,
    systemFallbackActive,
    effectiveFromEmail,
    customEmailStatus,
    customEmailStatusLabel,
    customEmailVerifiedAt: record.customEmailVerifiedAt || null,
    customEmailFailStreak: record.customEmailFailStreak ?? 0,
    customEmailLastErrorAt: record.customEmailLastErrorAt || null,
    fallbackToSystem: record.fallbackToSystem ?? true,
    domainEmailConfigs,
    previewDnsRecords: buildEmailDnsInstructions(""),
  };
}

/**
 * Updates tenant (or custom-domain Mức 2) email settings (§10.5, §10.6, API #15).
 * Enforces SSRF/DNS/port checks (C.5), re-auth + 2FA (C.7), UNVERIFIED state reset (C.2),
 * and notifies all tenant admins (E-10).
 */
export async function updateTenantEmailSettings(
  tenantId: string,
  userId: string,
  input: UpdateEmailSettingsInput,
  options?: UpdateEmailSettingsOptions
): Promise<AdminEmailSettingsView> {
  const current = await getTenantEmailSettings(tenantId);

  const touchesCustomMailServer =
    input.providerType !== undefined ||
    input.smtpHost !== undefined ||
    input.smtpPort !== undefined ||
    input.smtpUser !== undefined ||
    (input.smtpPass !== undefined && input.smtpPass !== "") ||
    (input.apiKey !== undefined && input.apiKey !== "") ||
    input.fallbackToSystem !== undefined ||
    input.customEmailModeEnabled !== undefined ||
    (!input.eventDomainId && !input.removeDomainEmailId && input.fromEmail !== undefined);

  // User decision 2026-11-19: Custom email is open to all packages uniformly;
  // only gated when Super Admin explicitly disables feature_flags.customEmailServerEnabled.
  if (touchesCustomMailServer && !current.customEmailServerEnabled) {
    const error: any = new Error(
      "Tổ chức chưa được cấp quyền tự cấu hình máy chủ Email riêng (vui lòng liên hệ Super Admin để bật)."
    );
    error.statusCode = 403;
    error.code = "FEATURE_DISABLED";
    throw error;
  }

  // Validate SSRF / DNS / port whitelist BEFORE saving (C.5 / E-05, E-06, E-07)
  if (touchesCustomMailServer || input.eventDomainId) {
    const nextProvider = input.providerType || (current.providerType as EmailProviderType);
    const nextHost = input.smtpHost !== undefined ? input.smtpHost : current.smtpHost;
    const nextPort = input.smtpPort !== undefined ? input.smtpPort : current.smtpPort;
    if (
      input.smtpHost !== undefined ||
      input.smtpPort !== undefined ||
      input.providerType === "SMTP" ||
      input.providerType === "SES"
    ) {
      await assertSafeEmailServerConfigInput(
        { providerType: nextProvider, smtpHost: nextHost, smtpPort: nextPort },
        options?.dnsLookup
      );
    }
  }

  // C.7 / E-10: Require current password (+ 2FA if enabled) when modifying custom mail server settings
  if (
    touchesCustomMailServer &&
    (options?.requireReauth ||
      input.currentPassword !== undefined ||
      input.totpCode !== undefined)
  ) {
    await verifyAdminReauthForEmailChange({
      userId,
      currentPassword: input.currentPassword,
      totpCode: input.totpCode,
      passwordVerifier: options?.passwordVerifier,
    });
  }

  if (input.removeDomainEmailId) {
    await db
      .delete(schema.emailSettings)
      .where(
        and(
          eq(schema.emailSettings.tenantId, tenantId),
          eq(schema.emailSettings.scope, "DOMAIN"),
          eq(schema.emailSettings.eventDomainId, input.removeDomainEmailId)
        )
      );
    clearSenderDnsVerificationCache();
    return await getTenantEmailSettings(tenantId);
  }

  if (input.fromName !== undefined) {
    const emailPolicy = await getEffectiveEmailPolicy().catch(() => DEFAULT_EMAIL_POLICY_SEED);
    input.fromName = validateSenderDisplayName(
      input.fromName,
      extractBlockedNamesFromPolicy(emailPolicy)
    );
  }

  // Determine whether tenant plan permits external HTTPS links in custom templates (C.9 / E-21)
  let allowExternalLinks = true;
  if (
    input.invitationBodyHtml !== undefined ||
    input.reminderBodyHtml !== undefined ||
    input.thankYouBodyHtml !== undefined
  ) {
    try {
      const planInfo = await getTenantPlanLimits(tenantId);
      const upperPlan = String(planInfo.planKey || planInfo.plan || "").toUpperCase();
      if (
        upperPlan === "FREE" ||
        upperPlan === "TRIAL" ||
        upperPlan === "SINGLE" ||
        planInfo.billingStatus === "FREE" ||
        planInfo.billingStatus === "TRIAL"
      ) {
        allowExternalLinks = false;
      }
    } catch {
      allowExternalLinks = false;
    }
  }

  if (input.fromEmail !== undefined) {
    if (!input.fromEmail.includes("@") || input.fromEmail.includes(" ")) {
      const error: any = new Error("Địa chỉ gửi không hợp lệ");
      error.statusCode = 422;
      error.code = "INVALID_FROM_EMAIL";
      throw error;
    }
  }

  if (input.replyTo !== undefined && input.replyTo !== null && input.replyTo.trim() !== "") {
    if (!input.replyTo.includes("@") || input.replyTo.includes(" ")) {
      const error: any = new Error("Địa chỉ nhận phản hồi không hợp lệ");
      error.statusCode = 422;
      error.code = "INVALID_REPLY_TO";
      throw error;
    }
  }

  // Handle DOMAIN-scoped email settings (Level 2)
  if (input.eventDomainId) {
    const [domainRow] = await db
      .select()
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.id, input.eventDomainId),
          eq(schema.eventDomains.tenantId, tenantId),
          ne(schema.eventDomains.status, "DISABLED")
        )
      )
      .limit(1);

    if (!domainRow) {
      const error: any = new Error("Không tìm thấy tên miền sự kiện thuộc tổ chức của bạn");
      error.statusCode = 404;
      error.code = "DOMAIN_NOT_FOUND";
      throw error;
    }

    const cleanFromEmail = input.fromEmail?.trim().toLowerCase() || "";
    const senderDomain = cleanFromEmail.split("@")[1] || "";
    if (!cleanFromEmail || !senderDomain || !doesEmailDomainMatchCustomHost(senderDomain, domainRow.hostname)) {
      const error: any = new Error(
        `Địa chỉ gửi phải thuộc tên miền đã gắn (${domainRow.hostname} hoặc tên miền gốc của nó).`
      );
      error.statusCode = 422;
      error.code = "DOMAIN_EMAIL_MISMATCH";
      throw error;
    }

    const existingDomainRow = await db
      .select()
      .from(schema.emailSettings)
      .where(
        and(
          eq(schema.emailSettings.tenantId, tenantId),
          eq(schema.emailSettings.scope, "DOMAIN"),
          eq(schema.emailSettings.eventDomainId, domainRow.id)
        )
      )
      .limit(1);

    const [tenantRecord] = await db
      .select()
      .from(schema.emailSettings)
      .where(eq(schema.emailSettings.id, current.id))
      .limit(1);

    if (existingDomainRow.length > 0) {
      const patchDomain: any = {
        fromEmail: cleanFromEmail,
        updatedBy: userId,
        updatedAt: new Date().toISOString(),
      };
      if (input.fromName) patchDomain.fromName = input.fromName.trim();
      if (input.replyTo !== undefined) {
        patchDomain.replyTo = input.replyTo ? input.replyTo.trim().toLowerCase() : null;
      }
      if (input.providerType) patchDomain.providerType = input.providerType;
      if (input.smtpHost !== undefined) patchDomain.smtpHost = input.smtpHost;
      if (input.smtpPort !== undefined) patchDomain.smtpPort = input.smtpPort;
      if (input.smtpUser !== undefined) patchDomain.smtpUser = input.smtpUser;
      if (input.smtpPass) patchDomain.smtpPassEncrypted = encryptSecret(input.smtpPass);
      if (input.apiKey) patchDomain.apiKeyEncrypted = encryptSecret(input.apiKey);

      await db
        .update(schema.emailSettings)
        .set(patchDomain)
        .where(eq(schema.emailSettings.id, existingDomainRow[0].id));
    } else {
      await db.insert(schema.emailSettings).values({
        tenantId,
        scope: "DOMAIN",
        eventDomainId: domainRow.id,
        providerType: (input.providerType || tenantRecord?.providerType || "SMTP") as any,
        fromName: input.fromName?.trim() || tenantRecord?.fromName || current.fromName,
        fromEmail: cleanFromEmail,
        replyTo:
          input.replyTo !== undefined
            ? input.replyTo
              ? input.replyTo.trim().toLowerCase()
              : null
            : tenantRecord?.replyTo || current.replyTo,
        smtpHost: input.smtpHost !== undefined ? input.smtpHost : tenantRecord?.smtpHost,
        smtpPort: input.smtpPort !== undefined ? input.smtpPort : tenantRecord?.smtpPort,
        smtpUser: input.smtpUser !== undefined ? input.smtpUser : tenantRecord?.smtpUser,
        smtpPassEncrypted: input.smtpPass
          ? encryptSecret(input.smtpPass)
          : tenantRecord?.smtpPassEncrypted,
        apiKeyEncrypted: input.apiKey
          ? encryptSecret(input.apiKey)
          : tenantRecord?.apiKeyEncrypted,
        invitationSubject:
          input.invitationSubject || tenantRecord?.invitationSubject || current.invitationSubject,
        invitationBodyHtml:
          input.invitationBodyHtml || tenantRecord?.invitationBodyHtml || current.invitationBodyHtml,
        reminderSubject:
          input.reminderSubject || tenantRecord?.reminderSubject || current.reminderSubject,
        reminderBodyHtml:
          input.reminderBodyHtml || tenantRecord?.reminderBodyHtml || current.reminderBodyHtml,
        thankYouSubject: tenantRecord?.thankYouSubject || null,
        thankYouBodyHtml: tenantRecord?.thankYouBodyHtml || null,
        updatedBy: userId,
      });
    }

    clearSenderDnsVerificationCache(senderDomain);
    return await getTenantEmailSettings(tenantId, { checkDns: true });
  }

  const changedCustomFields: string[] = [];
  const patchData: any = {
    updatedBy: userId,
    updatedAt: new Date().toISOString(),
  };

  if (input.providerType) {
    patchData.providerType = input.providerType;
    changedCustomFields.push("providerType");
  }
  if (input.fromName) patchData.fromName = input.fromName.trim();
  if (input.fromEmail) {
    patchData.fromEmail = input.fromEmail.trim().toLowerCase();
    changedCustomFields.push("fromEmail");
  }
  if (input.replyTo !== undefined) patchData.replyTo = input.replyTo ? input.replyTo.trim().toLowerCase() : null;
  if (input.smtpHost !== undefined) {
    patchData.smtpHost = input.smtpHost?.trim() || null;
    changedCustomFields.push("smtpHost");
  }
  if (input.smtpPort !== undefined) {
    patchData.smtpPort = input.smtpPort;
    changedCustomFields.push("smtpPort");
  }
  if (input.smtpUser !== undefined) {
    patchData.smtpUser = input.smtpUser?.trim() || null;
    changedCustomFields.push("smtpUser");
  }

  if (input.smtpPass) {
    patchData.smtpPassEncrypted = encryptSecret(input.smtpPass);
    changedCustomFields.push("smtpPass");
  }
  if (input.apiKey) {
    patchData.apiKeyEncrypted = encryptSecret(input.apiKey);
    changedCustomFields.push("apiKey");
  }

  if (input.fallbackToSystem !== undefined) {
    patchData.fallbackToSystem = Boolean(input.fallbackToSystem);
    changedCustomFields.push("fallbackToSystem");
  }

  if (input.invitationSubject) patchData.invitationSubject = input.invitationSubject;
  if (input.invitationBodyHtml !== undefined) {
    patchData.invitationBodyHtml = sanitizeEmailTemplateHtml(input.invitationBodyHtml, {
      allowExternalLinks,
    });
  }
  if (input.reminderSubject) patchData.reminderSubject = input.reminderSubject;
  if (input.reminderBodyHtml !== undefined) {
    patchData.reminderBodyHtml = sanitizeEmailTemplateHtml(input.reminderBodyHtml, {
      allowExternalLinks,
    });
  }
  if (input.thankYouSubject !== undefined) patchData.thankYouSubject = input.thankYouSubject;
  if (input.thankYouBodyHtml !== undefined) {
    patchData.thankYouBodyHtml =
      input.thankYouBodyHtml === null
        ? null
        : sanitizeEmailTemplateHtml(input.thankYouBodyHtml, { allowExternalLinks });
  }

  // C.2 / E-04: Editing any connection setting resets ACTIVE -> UNVERIFIED (or OFF if disabled)
  const touchesConnectionFields = changedCustomFields.some((f) =>
    ["providerType", "fromEmail", "smtpHost", "smtpPort", "smtpUser", "smtpPass", "apiKey"].includes(f)
  );
  if (input.customEmailModeEnabled === false) {
    patchData.customEmailStatus = "OFF";
    patchData.customEmailVerifiedAt = null;
    patchData.customEmailFailStreak = 0;
    changedCustomFields.push("customEmailModeEnabled");
  } else if (touchesConnectionFields || input.customEmailModeEnabled === true) {
    patchData.customEmailStatus = "UNVERIFIED";
    patchData.customEmailVerifiedAt = null;
    patchData.customEmailFailStreak = 0;
  }

  await db
    .update(schema.emailSettings)
    .set(patchData)
    .where(eq(schema.emailSettings.id, current.id));

  // C.7 / E-10: Audit (field names only — ZERO secret values) + Notify all tenant Admins via SYSTEM_NOTICE
  if (touchesCustomMailServer && changedCustomFields.length > 0) {
    await logAudit({
      tenantId,
      actorUserId: userId,
      action: "email.settings.change",
      entityType: "email_settings",
      entityId: current.id,
      detail: {
        changedFields: changedCustomFields,
        customEmailStatus: patchData.customEmailStatus || current.customEmailStatus,
      },
      ip: options?.ip ?? null,
    });

    if (options?.notifyAdmins !== false) {
      await notifyAllTenantAdminsOfEmailChange({
        tenantId,
        actorUserId: userId,
        changedFields: changedCustomFields,
      }).catch(() => {});
    }
  }

  return await getTenantEmailSettings(tenantId);
}

/**
 * Verifies SPF/DKIM/DMARC DNS records for a configured custom domain email (§10.6, §17.9, §18.7).
 */
export async function verifyDomainSenderEmailDns(
  tenantId: string,
  eventDomainId: string,
  dnsAdapter?: DnsLookupAdapter
) {
  const [dom] = await db
    .select()
    .from(schema.eventDomains)
    .where(
      and(
        eq(schema.eventDomains.id, eventDomainId),
        eq(schema.eventDomains.tenantId, tenantId),
        ne(schema.eventDomains.status, "DISABLED")
      )
    )
    .limit(1);

  if (!dom) {
    const error: any = new Error("Không tìm thấy tên miền riêng");
    error.statusCode = 404;
    error.code = "DOMAIN_NOT_FOUND";
    throw error;
  }

  const [domainEmail] = await db
    .select()
    .from(schema.emailSettings)
    .where(
      and(
        eq(schema.emailSettings.tenantId, tenantId),
        eq(schema.emailSettings.scope, "DOMAIN"),
        eq(schema.emailSettings.eventDomainId, dom.id)
      )
    )
    .limit(1);

  const senderDomain = domainEmail?.fromEmail
    ? (domainEmail.fromEmail.split("@")[1] || "").trim().toLowerCase()
    : getRootSenderDomainFromHost(dom.hostname);

  const dnsResult = await verifyEmailSenderDomainDns(senderDomain, dnsAdapter);
  clearSenderDnsVerificationCache(senderDomain);

  const level2Ready = Boolean(
    dom.status === "ACTIVE" && domainEmail && dnsResult.verified
  );

  const missing = computeMissingDnsRecords(dnsResult);

  return {
    eventDomainId: dom.id,
    hostname: dom.hostname,
    domainStatus: dom.status,
    senderDomain,
    fromEmail: domainEmail?.fromEmail || null,
    level2Ready,
    spfOk: dnsResult.spfOk,
    dkimOk: dnsResult.dkimOk,
    dmarcOk: dnsResult.dmarcOk,
    missing,
    statusMessage: level2Ready
      ? "Email đã sẵn sàng, hạn chế vào thư rác"
      : "Email đang gửi từ địa chỉ mặc định để tránh vào thư rác",
    dnsRecords: buildEmailDnsInstructions(senderDomain, dnsResult),
  };
}

export interface TestSendEmailOptions {
  eventId?: string;
  eventName?: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  sentBy?: "ADMIN" | "SYSTEM";
  ip?: string | null;
  activateCustomOnSuccess?: boolean;
  skipRateLimit?: boolean;
  dnsLookup?: SmtpDnsLookupFn;
  smtpTransportFactory?: SmtpTransportFactory;
  enforceSmtpSecurityInTests?: boolean;
}

/**
 * Sends a test email strictly to the logged-in Admin's own email (C.6 / E-09),
 * enforces Super-Admin-configurable hourly rate limit per tenant (default 5/hr),
 * validates SMTP SSRF/DNS/port/TLS (C.5), and promotes customEmailStatus = ACTIVE only on real success (C.2 / C.11).
 */
export async function testSendEmail(
  tenantId: string,
  toEmail: string,
  eventDomainId?: string | null,
  options?: TestSendEmailOptions
): Promise<{
  success: boolean;
  message: string;
  emailLogId?: string;
  status?: "SENT" | "FAILED";
  provider?: string;
  customEmailStatus?: CustomEmailStatus;
  errorCode?: string;
  statusCode?: number;
}> {
  const cleanToEmail = String(toEmail || "").trim().toLowerCase();
  if (!cleanToEmail || !cleanToEmail.includes("@")) {
    return {
      success: false,
      errorCode: "INVALID_EMAIL",
      statusCode: 422,
      message: "Địa chỉ email nhận không hợp lệ",
    };
  }

  // C.6 / E-09: Only allowed to send test emails to the logged-in Admin's own email address
  if (options?.actorEmail) {
    const cleanActor = options.actorEmail.trim().toLowerCase();
    if (cleanToEmail !== cleanActor) {
      return {
        success: false,
        errorCode: "TEST_EMAIL_SELF_ONLY",
        statusCode: 403,
        message: `Chỉ được gửi Email kiểm tra tới chính địa chỉ đăng nhập của bạn (${cleanActor}).`,
      };
    }
  }

  const emailPolicy = await getEffectiveEmailPolicy().catch(() => DEFAULT_EMAIL_POLICY_SEED);

  // C.6 / E-09: Dynamic hourly rate limit per tenant (seed 5/hr/tenant from Super Admin config)
  if (!options?.skipRateLimit) {
    const limitResult = await checkPersistentRateLimit(
      `email:test:${tenantId}`,
      emailPolicy.testEmailMaxPerHourPerTenant,
      3600
    );
    if (!limitResult.allowed) {
      return {
        success: false,
        errorCode: "RATE_LIMITED",
        statusCode: 429,
        message: `Tổ chức đã đạt giới hạn tối đa ${emailPolicy.testEmailMaxPerHourPerTenant} lần gửi Email kiểm tra trong 1 giờ. Vui lòng thử lại sau.`,
      };
    }
  }

  let resolved: Awaited<ReturnType<typeof resolveEmailRoute>>["credentials"] | null = null;
  let resolvedRoute: Awaited<ReturnType<typeof resolveEmailRoute>> | null = null;
  let result: {
    success: boolean;
    messageId?: string;
    errorMessage?: string;
    provider?: string;
    fromDomain?: string;
  } = { success: false, errorMessage: "Chưa thực hiện gửi email" };

  let subject = options?.eventName
    ? `[Email kiểm tra] Thiệp mời: ${options.eventName}`
    : `Email kiểm tra cấu hình gửi thư — Picity Check-in`;

  try {
    resolvedRoute = await resolveEmailRoute("EVENT", tenantId, eventDomainId, {
      forceFreshDnsCheck: true,
      allowUnverifiedCustomPreview: Boolean(options?.activateCustomOnSuccess),
    });
    resolved = resolvedRoute.credentials;

    // Validate SMTP security on active/preview config before dispatching
    if (resolved.providerType === "SMTP" || resolved.providerType === "SES") {
      if (resolved.smtpHost && resolved.smtpHost.trim()) {
        await assertSafeEmailServerConfigInput(
          {
            providerType: resolved.providerType,
            smtpHost: resolved.smtpHost,
            smtpPort: resolved.smtpPort,
          },
          options?.dnsLookup
        );
      }
    }

    const levelLabel =
      resolved.level === "LEVEL_2"
        ? "Mức 2 — Gửi từ tên miền riêng đã xác thực"
        : resolvedRoute.route === "TENANT"
          ? "Máy chủ Email riêng của tổ chức"
          : "Mức 1 — Gửi từ địa chỉ mặc định của hệ thống";

    const [tenantRow] = await db
      .select({
        contactPhone: schema.tenants.contactPhone,
        brandConfig: schema.tenants.brandConfig,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);

    let eventRow: typeof schema.events.$inferSelect | null = null;
    if (options?.eventId) {
      const [foundEvent] = await db
        .select()
        .from(schema.events)
        .where(
          and(
            eq(schema.events.id, options.eventId),
            eq(schema.events.tenantId, tenantId)
          )
        )
        .limit(1);
      eventRow = foundEvent || null;
    }

    const effectiveDomain = eventRow
      ? await getEffectiveEventDomainInfo(eventRow.id, eventRow.slug)
      : null;
    const baseUrl =
      effectiveDomain?.baseUrl ||
      (process.env.APP_BASE_URL || "https://checkin.picity.vn").replace(/\/+$/, "");

    const sampleTicketCode = `${eventRow?.ticketPrefix || "PCT"}-TEST01`;
    const sampleSig = signTicket(sampleTicketCode, eventRow?.id || tenantId);
    const eventName = eventRow?.name || options?.eventName || "Sự kiện Picity Check-in";
    const eventLocation = eventRow?.location || "Trung tâm Hội nghị Picity";
    const eventDateTime = new Date(eventRow?.startsAt || Date.now()).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    const invCfg =
      eventRow?.invitationConfig && typeof eventRow.invitationConfig === "object"
        ? (eventRow.invitationConfig as EventInvitationConfig)
        : {};
    const isCustom = invCfg.templateMode === "CUSTOM_IMAGE";

    const [templateSel, brandOverride, resolvedCustomBg] = await Promise.all([
      resolveEventTemplateSelection(invCfg),
      eventRow ? resolveCardBrandOverride(eventRow, tenantRow?.brandConfig) : Promise.resolve(undefined),
      isCustom && invCfg.customBackgroundUrl
        ? resolveImageAsDataUrl(invCfg.customBackgroundUrl)
        : Promise.resolve(null),
    ]);

    const pngBuffer = await renderInvitationCard({
      ticketCode: sampleTicketCode,
      signature: sampleSig,
      eventName,
      startsAt: eventRow?.startsAt || new Date(),
      location: eventLocation,
      fullName: "Khách mời kiểm tra",
      agencyName: "Đơn vị kiểm tra",
      attendeeTypeName: "Khách",
      templateKey: templateSel.templateKey,
      templateLayout: templateSel.templateLayout,
      templateMode: isCustom ? "CUSTOM_IMAGE" : "SYSTEM",
      customBackgroundUrl: resolvedCustomBg,
      customLayout: isCustom ? normalizeCustomInvitationLayout(invCfg.customLayout) : undefined,
      brandOverride,
      domain: baseUrl,
    });

    const landingCfg =
      eventRow?.landingConfig && typeof eventRow.landingConfig === "object"
        ? (eventRow.landingConfig as Record<string, any>)
        : {};
    const explicitMapUrl =
      typeof landingCfg.mapUrl === "string" && /^https?:\/\//i.test(landingCfg.mapUrl.trim())
        ? landingCfg.mapUrl.trim()
        : typeof landingCfg.mapEmbedUrl === "string" &&
            /^https?:\/\//i.test(landingCfg.mapEmbedUrl.trim()) &&
            !landingCfg.mapEmbedUrl.includes("/maps/embed")
          ? landingCfg.mapEmbedUrl.trim()
          : null;
    const mapUrl = buildDefaultMapUrl(eventLocation, explicitMapUrl);
    const hotline =
      (typeof landingCfg.hotline === "string" && landingCfg.hotline.trim()) ||
      (typeof landingCfg.footerContact === "string" && landingCfg.footerContact.trim()) ||
      tenantRow?.contactPhone?.trim() ||
      resolved.replyTo ||
      "";

    const testTicketUrl = `${baseUrl}/t/${sampleTicketCode}`;
    const composed = composeInvitationEmail(
      {
        fullName: "Khách mời kiểm tra",
        eventName,
        eventDateTime,
        eventLocation,
        mapUrl: mapUrl || undefined,
        hotline: hotline || undefined,
        ticketCode: sampleTicketCode,
        ticketUrl: testTicketUrl,
        agencyName: "Đơn vị kiểm tra",
        attendeeTypeName: "Khách",
      },
      pngBuffer,
      `Email kiểm tra — {{eventName}} ({{ticketCode}})`,
      resolved.invitationBodyHtml || undefined
    );
    subject = composed.subject;

    const testBannerHtml = `<div style="max-width:600px;margin:0 auto 12px;padding:10px 14px;border-radius:6px;background-color:#eff6ff;border:1px solid #bfdbfe;font-family:Arial,sans-serif;font-size:12px;color:#1e3a8a;">
      <strong>[EMAIL KIỂM TRA CẤU HÌNH]</strong> Gửi từ <strong>${escapeHtml(resolved.fromName)}</strong> &lt;${escapeHtml(resolved.fromEmail)}&gt; • ${levelLabel}
    </div>`;

    result = await sendEmailWithProvider(
      {
        to: cleanToEmail,
        fromName: resolved.fromName,
        fromEmail: resolved.fromEmail,
        replyTo: resolved.replyTo || undefined,
        subject: composed.subject,
        html: `${testBannerHtml}${composed.html}`,
        text: `[EMAIL KIỂM TRA - ${resolved.fromName} <${resolved.fromEmail}>]\n\n${composed.text}`,
        attachments: composed.attachments,
      },
      resolved,
      {
        dnsLookup: options?.dnsLookup,
        smtpTransportFactory: options?.smtpTransportFactory,
        enforceSmtpSecurityInTests: options?.enforceSmtpSecurityInTests,
      }
    );
  } catch (err: any) {
    result = {
      success: false,
      errorMessage: err?.message || "Lỗi cấu hình hoặc kết nối nhà cung cấp email",
      provider: resolved?.providerType,
      fromDomain: resolved?.fromDomain,
    };
  }

  const finalStatus: "SENT" | "FAILED" = result.success ? "SENT" : "FAILED";
  const nowIso = new Date().toISOString();
  let emailLogId: string | undefined;

  if (options?.eventId) {
    try {
      const [insertedLog] = await db
        .insert(schema.emailLogs)
        .values({
          tenantId,
          registrationId: null,
          eventId: options.eventId,
          type: "INVITATION",
          toEmail: cleanToEmail,
          fromDomain: result.fromDomain || resolved?.fromDomain || null,
          route: resolvedRoute?.route || "SYSTEM",
          fallbackReason: resolvedRoute?.fallbackReason || null,
          subject,
          status: finalStatus,
          providerMessageId: result.messageId || null,
          errorMessage: result.success ? null : result.errorMessage || "Lỗi nhà cung cấp email",
          sentBy: options.sentBy || "ADMIN",
          sentAt: result.success ? nowIso : null,
        })
        .returning({ id: schema.emailLogs.id });

      emailLogId = insertedLog?.id;
    } catch (logErr: any) {
      if (result.success) {
        return {
          success: false,
          status: "FAILED",
          provider: result.provider || resolved?.providerType,
          message: `Gửi email qua ${result.provider || resolved?.providerType || "nhà cung cấp"} nhưng không ghi được email_logs: ${logErr?.message || "DB error"}`,
        };
      }
    }
  }

  if (options?.eventId || options?.actorUserId) {
    await logAudit({
      tenantId,
      actorUserId: options?.actorUserId ?? null,
      action: "email.test.send",
      entityType: options?.eventId ? "event" : "email_settings",
      entityId: options?.eventId || tenantId,
      detail: {
        toEmail: cleanToEmail,
        fromEmail: resolved?.fromEmail || null,
        route: resolvedRoute?.route || "SYSTEM",
        providerType: result.provider || resolved?.providerType || null,
        level: resolved?.level || null,
        status: finalStatus,
        emailLogId: emailLogId || null,
        errorMessage: result.success ? null : result.errorMessage || "Lỗi nhà cung cấp email",
      },
      ip: options?.ip ?? null,
    });
  }

  let updatedCustomStatus: CustomEmailStatus | undefined;
  // C.2 / C.11: Promote UNVERIFIED/DEGRADED -> ACTIVE ONLY when test send through TENANT custom config succeeded
  if (
    options?.activateCustomOnSuccess &&
    resolvedRoute?.route === "TENANT"
  ) {
    if (result.success) {
      await db
        .update(schema.emailSettings)
        .set({
          customEmailStatus: "ACTIVE",
          customEmailVerifiedAt: nowIso,
          customEmailFailStreak: 0,
          customEmailLastErrorAt: null,
          updatedAt: nowIso,
        })
        .where(
          and(
            eq(schema.emailSettings.tenantId, tenantId),
            eq(schema.emailSettings.scope, "TENANT")
          )
        );
      updatedCustomStatus = "ACTIVE";
    } else {
      await db
        .update(schema.emailSettings)
        .set({
          customEmailLastErrorAt: nowIso,
          updatedAt: nowIso,
        })
        .where(
          and(
            eq(schema.emailSettings.tenantId, tenantId),
            eq(schema.emailSettings.scope, "TENANT")
          )
        );
    }
  }

  return {
    success: result.success,
    status: finalStatus,
    provider: result.provider || resolved?.providerType,
    emailLogId,
    customEmailStatus: updatedCustomStatus,
    message: result.success
      ? `Email kiểm tra đã được gửi thành công tới ${cleanToEmail} (${resolved?.fromEmail || ""})`
      : `Gửi email kiểm tra thất bại: ${result.errorMessage || "Lỗi nhà cung cấp"}`,
  };
}
