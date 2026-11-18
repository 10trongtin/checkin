import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, ne } from "drizzle-orm";
import { encryptSecret } from "@/lib/crypto/encryption";
import { logAudit } from "@/lib/audit/log";
import {
  clearSenderDnsVerificationCache,
  doesEmailDomainMatchCustomHost,
  hasCustomEmailCredentials,
  resolveEmailSettings,
  sendEmailWithProvider,
} from "@/lib/email/service";
import { buildDefaultMapUrl, composeInvitationEmail, escapeHtml } from "@/lib/email/composer";
import { renderInvitationCard } from "@/lib/ticket/render";
import {
  resolveCardBrandOverride,
  resolveEventTemplateSelection,
  resolveImageAsDataUrl,
} from "@/lib/ticket/render-service";
import { signTicket } from "@/lib/ticket/crypto";
import { uploadInvitationCard } from "@/lib/storage";
import { EventInvitationConfig, normalizeCustomInvitationLayout } from "@/lib/templates";
import {
  type DnsLookupAdapter,
  extractRootDomain,
  getEffectiveEventDomainInfo,
  verifyEmailSenderDomainDns,
} from "@/lib/saas/domains";
import { getTenantPlanLimits } from "@/lib/saas/limits";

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
  domainEmailConfigs: DomainEmailConfigView[];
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
  invitationSubject?: string;
  invitationBodyHtml?: string;
  reminderSubject?: string;
  reminderBodyHtml?: string;
  thankYouSubject?: string | null;
  thankYouBodyHtml?: string | null;
  eventDomainId?: string;
  removeDomainEmailId?: string;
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

/**
 * Gets or creates tenant email settings (§10.5, §10.6, API #15).
 */
export async function getTenantEmailSettings(
  tenantId: string,
  options?: { checkDns?: boolean; dnsAdapter?: DnsLookupAdapter }
): Promise<AdminEmailSettingsView> {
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
    // Create default Level 1 email settings
    const [created] = await db
      .insert(schema.emailSettings)
      .values({
        tenantId,
        scope: "TENANT",
        providerType: "SMTP",
        fromName: "Ban Tổ Chức Picity",
        fromEmail: "ve-moi@picity.vn",
        replyTo: "hotro@picity.vn",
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

  // Load tenant custom domains and any DOMAIN-scoped email settings (§10.6)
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

  const { featureFlags } = await getTenantPlanLimits(tenantId);
  const hasTenantCredentials = hasCustomEmailCredentials(record);
  const resolvedPreview = await resolveEmailSettings(tenantId, null, {
    dnsAdapter: options?.dnsAdapter,
  }).catch(() => null);
  const systemFallbackActive =
    !featureFlags.customEmailServerEnabled || !hasTenantCredentials;
  const effectiveFromEmail = resolvedPreview?.fromEmail || record.fromEmail;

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
    hasTenantCredentials,
    systemFallbackActive,
    effectiveFromEmail,
    domainEmailConfigs,
  };
}

/**
 * Updates tenant (or custom-domain Mức 2) email settings (§10.5, §10.6, API #15).
 */
export async function updateTenantEmailSettings(
  tenantId: string,
  userId: string,
  input: UpdateEmailSettingsInput
): Promise<AdminEmailSettingsView> {
  const current = await getTenantEmailSettings(tenantId);

  const touchesCustomMailServer =
    input.providerType !== undefined ||
    input.smtpHost !== undefined ||
    input.smtpPort !== undefined ||
    input.smtpUser !== undefined ||
    (input.smtpPass !== undefined && input.smtpPass !== "") ||
    (input.apiKey !== undefined && input.apiKey !== "") ||
    (!input.eventDomainId && !input.removeDomainEmailId && input.fromEmail !== undefined);

  if (touchesCustomMailServer && !current.customEmailServerEnabled) {
    const error: any = new Error(
      "Tổ chức chưa được cấp quyền tự cấu hình máy chủ Email riêng (vui lòng liên hệ Super Admin để bật)."
    );
    error.statusCode = 403;
    error.code = "FEATURE_DISABLED";
    throw error;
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

  // Validate 3 separate fields (§10.5)
  if (input.fromName !== undefined) {
    if (input.fromName.includes("\n") || input.fromName.includes("\r")) {
      const error: any = new Error("Tên hiển thị người gửi không được chứa ký tự xuống dòng");
      error.statusCode = 422;
      error.code = "INVALID_FROM_NAME";
      throw error;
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

  const patchData: any = {
    updatedBy: userId,
    updatedAt: new Date().toISOString(),
  };

  if (input.providerType) patchData.providerType = input.providerType;
  if (input.fromName) patchData.fromName = input.fromName.trim();
  if (input.fromEmail) patchData.fromEmail = input.fromEmail.trim().toLowerCase();
  if (input.replyTo !== undefined) patchData.replyTo = input.replyTo ? input.replyTo.trim().toLowerCase() : null;
  if (input.smtpHost !== undefined) patchData.smtpHost = input.smtpHost;
  if (input.smtpPort !== undefined) patchData.smtpPort = input.smtpPort;
  if (input.smtpUser !== undefined) patchData.smtpUser = input.smtpUser;

  if (input.smtpPass) {
    patchData.smtpPassEncrypted = encryptSecret(input.smtpPass);
  }
  if (input.apiKey) {
    patchData.apiKeyEncrypted = encryptSecret(input.apiKey);
  }

  if (input.invitationSubject) patchData.invitationSubject = input.invitationSubject;
  if (input.invitationBodyHtml) patchData.invitationBodyHtml = input.invitationBodyHtml;
  if (input.reminderSubject) patchData.reminderSubject = input.reminderSubject;
  if (input.reminderBodyHtml) patchData.reminderBodyHtml = input.reminderBodyHtml;
  if (input.thankYouSubject !== undefined) patchData.thankYouSubject = input.thankYouSubject;
  if (input.thankYouBodyHtml !== undefined) patchData.thankYouBodyHtml = input.thankYouBodyHtml;

  await db
    .update(schema.emailSettings)
    .set(patchData)
    .where(eq(schema.emailSettings.id, current.id));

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
  sentBy?: "ADMIN" | "SYSTEM";
  ip?: string | null;
}

/**
 * Sends a test email to verify configuration (§10.5, API #15, BT-32).
 * When `options.eventId` is passed (e.g. Wizard Step 3), always persists a row in `email_logs`
 * (`SENT` or `FAILED`, `registrationId = null`) and records `email.test.send` in `audit_logs`.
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
}> {
  if (!toEmail || !toEmail.includes("@")) {
    return { success: false, message: "Địa chỉ email nhận không hợp lệ" };
  }

  let resolved: Awaited<ReturnType<typeof resolveEmailSettings>> | null = null;
  let result: {
    success: boolean;
    messageId?: string;
    errorMessage?: string;
    provider?: string;
    fromDomain?: string;
  } = { success: false, errorMessage: "Chưa thực hiện gửi email" };

  let subject = options?.eventName
    ? `[Kiểm tra] Thiệp mời: ${options.eventName}`
    : `[Kiểm tra] Thiệp mời kiểm tra cấu hình email Picity Check-in`;

  try {
    resolved = await resolveEmailSettings(tenantId, eventDomainId, {
      forceFreshDnsCheck: true,
    });
    const levelLabel =
      resolved.level === "LEVEL_2"
        ? "Mức 2 — Gửi từ tên miền riêng đã xác thực"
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
      `[Kiểm tra] Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}`,
      resolved.invitationBodyHtml || undefined
    );
    subject = composed.subject;

    let inlineImageUrl: string | undefined;
    if (process.env.NODE_ENV !== "test" && eventRow) {
      const uploadedUrl = await uploadInvitationCard(pngBuffer, {
        tenantId,
        eventId: eventRow.id,
        ticketCode: "TEST-PREVIEW",
      }).catch(() => "");
      if (uploadedUrl && uploadedUrl.startsWith("https://")) {
        inlineImageUrl = uploadedUrl;
      }
    }

    const testBannerHtml = `<div style="max-width:600px;margin:0 auto 12px;padding:10px 14px;border-radius:6px;background-color:#eff6ff;border:1px solid #bfdbfe;font-family:Arial,sans-serif;font-size:12px;color:#1e3a8a;">
      <strong>[EMAIL KIỂM TRA CẤU HÌNH]</strong> Gửi từ <strong>${escapeHtml(resolved.fromName)}</strong> &lt;${escapeHtml(resolved.fromEmail)}&gt; • ${levelLabel}
    </div>`;

    result = await sendEmailWithProvider(
      {
        to: toEmail,
        fromName: resolved.fromName,
        fromEmail: resolved.fromEmail,
        replyTo: resolved.replyTo || undefined,
        subject: composed.subject,
        html: `${testBannerHtml}${composed.html}`,
        text: `[EMAIL KIỂM TRA CẤU HÌNH - ${resolved.fromName} <${resolved.fromEmail}>]\n\n${composed.text}`,
        attachments: composed.attachments,
        inlineImageUrl,
      },
      resolved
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
          toEmail,
          fromDomain: result.fromDomain || resolved?.fromDomain || null,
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
      // Do not falsely report email test as cleanly logged if logging failed
      if (result.success) {
        return {
          success: false,
          status: "FAILED",
          provider: result.provider || resolved?.providerType,
          message: `Gửi email qua ${result.provider || resolved?.providerType || "nhà cung cấp"} nhưng không ghi được email_logs: ${logErr?.message || "DB error"}`,
        };
      }
    }

    await logAudit({
      tenantId,
      actorUserId: options.actorUserId ?? null,
      action: "email.test.send",
      entityType: "event",
      entityId: options.eventId,
      detail: {
        toEmail,
        fromEmail: resolved?.fromEmail || null,
        providerType: result.provider || resolved?.providerType || null,
        level: resolved?.level || null,
        status: finalStatus,
        emailLogId: emailLogId || null,
        errorMessage: result.success ? null : result.errorMessage || "Lỗi nhà cung cấp email",
      },
      ip: options.ip ?? null,
    });
  }

  return {
    success: result.success,
    status: finalStatus,
    provider: result.provider || resolved?.providerType,
    emailLogId,
    message: result.success
      ? `Email kiểm tra đã được gửi thành công tới ${toEmail} (${resolved?.fromEmail || ""})`
      : `Gửi email kiểm tra thất bại: ${result.errorMessage || "Lỗi nhà cung cấp"}`,
  };
}
