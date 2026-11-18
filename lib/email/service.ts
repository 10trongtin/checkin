import { eq, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { decryptSecret } from "@/lib/crypto/encryption";
import {
  EmailAttachment,
  EmailProviderType,
  EmailSettingsResolved,
  EmailType,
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
import { sendViaSmtp } from "./providers/smtp";
import { sendViaResend } from "./providers/resend";
import { sendViaSendGrid } from "./providers/sendgrid";
import { sendViaSes } from "./providers/ses";
import { sendViaBrevo } from "./providers/brevo";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import {
  type DnsLookupAdapter,
  getEffectiveEventDomainInfo,
  isSecondLevelPublicSuffix,
  verifyEmailSenderDomainDns,
} from "@/lib/saas/domains";
import { resolveFeatureFlags } from "@/lib/saas/limits";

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
      }
    | null
    | undefined
): boolean {
  if (!row) return false;
  const provider = String(row.providerType || "SMTP").toUpperCase();
  if (provider === "MOCK") return true;
  if (provider === "SMTP") {
    return Boolean(row.smtpHost && row.smtpHost.trim().length > 0);
  }
  return Boolean(row.apiKeyEncrypted && row.apiKeyEncrypted.length > 0);
}

/**
 * Resolves active email settings following priority:
 * 1. Event Custom Domain (scope = DOMAIN, if verified) -> Level 2
 * 2. Tenant Settings (scope = TENANT, if customEmailServerEnabled & has credentials; otherwise inherits SYSTEM transport)
 * 3. System Settings (scope = SYSTEM) -> Level 1 fallback
 * 4. Environment Fallback
 */
export async function resolveEmailSettings(
  tenantId?: string | null,
  eventDomainId?: string | null,
  options?: { dnsAdapter?: DnsLookupAdapter; forceFreshDnsCheck?: boolean }
): Promise<EmailSettingsResolved> {
  const fallbackFromEmail =
    process.env.EMAIL_FALLBACK_FROM_EMAIL ||
    process.env.EMAIL_FALLBACK_FROM ||
    "events@picity.vn";
  const defaultFallback: EmailSettingsResolved = {
    providerType:
      (process.env.EMAIL_FALLBACK_PROVIDER as EmailProviderType) ||
      (process.env.EMAIL_PROVIDER as EmailProviderType) ||
      (process.env.NODE_ENV === "test" ? "MOCK" : "SMTP"),
    fromName: process.env.EMAIL_FALLBACK_FROM_NAME || "Picity Events",
    fromEmail: fallbackFromEmail,
    replyTo: process.env.EMAIL_FALLBACK_REPLY_TO || "support@picity.vn",
    smtpHost: process.env.EMAIL_FALLBACK_SMTP_HOST || "localhost",
    smtpPort: process.env.EMAIL_FALLBACK_SMTP_PORT ? parseInt(process.env.EMAIL_FALLBACK_SMTP_PORT, 10) : 587,
    smtpUser: process.env.EMAIL_FALLBACK_SMTP_USER || "",
    smtpPass: process.env.EMAIL_FALLBACK_SMTP_PASS || "",
    apiKey: process.env.EMAIL_FALLBACK_API_KEY || process.env.EMAIL_API_KEY || "",
    level: "LEVEL_1",
    fromDomain: fallbackFromEmail.split("@")[1] || "picity.vn",
    invitationSubject: "Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}",
    invitationBodyHtml: "",
    reminderSubject: "Nhắc lịch: {{eventName}} — Sắp diễn ra",
    reminderBodyHtml: "",
  };

  // If in unit test and no DB records requested
  if (process.env.NODE_ENV === "test" && !tenantId) {
    return defaultFallback;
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

  const getSystemRow = async () => {
    const rows = await db
      .select()
      .from(schema.emailSettings)
      .where(eq(schema.emailSettings.scope, "SYSTEM"))
      .limit(1);
    return rows[0] || null;
  };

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

  // 1. Check DOMAIN scope if eventDomainId provided (§10.6, §17.9, §18.7)
  // Only use Level 2 when event_domains is ACTIVE and sender domain passes SPF/DKIM/DMARC.
  // Otherwise automatically fall back to TENANT / SYSTEM (Level 1) so mail never stalls or fails DMARC.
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
            let transportSource: typeof s | null = hasCustomEmailCredentials(s) ? s : null;
            if (!transportSource && customEmailServerEnabled) {
              const tRow = await getTenantRow();
              if (hasCustomEmailCredentials(tRow)) transportSource = tRow;
            }
            if (!transportSource) {
              const sysRow = await getSystemRow();
              if (hasCustomEmailCredentials(sysRow)) transportSource = sysRow;
            }
            const t = transportSource || s;

            return {
              id: s.id,
              tenantId: s.tenantId,
              providerType: (t.providerType as EmailProviderType) || "SMTP",
              fromName: s.fromName,
              fromEmail: s.fromEmail,
              replyTo: s.replyTo,
              smtpHost: t.smtpHost,
              smtpPort: t.smtpPort,
              smtpUser: t.smtpUser,
              smtpPass: t.smtpPassEncrypted ? decryptSecret(t.smtpPassEncrypted) : null,
              apiKey: t.apiKeyEncrypted ? decryptSecret(t.apiKeyEncrypted) : null,
              level: "LEVEL_2",
              fromDomain,
              invitationSubject: s.invitationSubject,
              invitationBodyHtml: s.invitationBodyHtml,
              reminderSubject: s.reminderSubject,
              reminderBodyHtml: s.reminderBodyHtml,
              thankYouSubject: s.thankYouSubject,
              thankYouBodyHtml: s.thankYouBodyHtml,
            };
          }
        }
      }
    }
  }

  // 2. Check TENANT scope
  const tenantSettings = await getTenantRow();
  if (tenantSettings) {
    const s = tenantSettings;
    const canUseTenantServer = customEmailServerEnabled && hasCustomEmailCredentials(s);

    if (canUseTenantServer) {
      const fromDomain = s.fromEmail.split("@")[1] || "picity.vn";
      return {
        id: s.id,
        tenantId: s.tenantId,
        providerType: (s.providerType as EmailProviderType) || "SMTP",
        fromName: s.fromName,
        fromEmail: s.fromEmail,
        replyTo: s.replyTo,
        smtpHost: s.smtpHost,
        smtpPort: s.smtpPort,
        smtpUser: s.smtpUser,
        smtpPass: s.smtpPassEncrypted ? decryptSecret(s.smtpPassEncrypted) : null,
        apiKey: s.apiKeyEncrypted ? decryptSecret(s.apiKeyEncrypted) : null,
        level: "LEVEL_1",
        fromDomain,
        invitationSubject: s.invitationSubject,
        invitationBodyHtml: s.invitationBodyHtml,
        reminderSubject: s.reminderSubject,
        reminderBodyHtml: s.reminderBodyHtml,
        thankYouSubject: s.thankYouSubject,
        thankYouBodyHtml: s.thankYouBodyHtml,
      };
    }

    // Tenant hasn't configured its own ESP credentials OR customEmailServerEnabled=false -> fall back to SYSTEM transport
    const sys = await getSystemRow();
    const useSystemTransport =
      !customEmailServerEnabled || (sys !== null && hasCustomEmailCredentials(sys));

    if (useSystemTransport) {
      const transport = sys || defaultFallback;
      const effectiveFromEmail = sys?.fromEmail || defaultFallback.fromEmail;
      return {
        id: s.id,
        tenantId: s.tenantId,
        providerType: (transport.providerType as EmailProviderType) || "SMTP",
        fromName: s.fromName || transport.fromName,
        fromEmail: effectiveFromEmail,
        replyTo: s.replyTo || transport.replyTo || null,
        smtpHost: transport.smtpHost ?? null,
        smtpPort: transport.smtpPort ?? null,
        smtpUser: transport.smtpUser ?? null,
        smtpPass: sys
          ? sys.smtpPassEncrypted
            ? decryptSecret(sys.smtpPassEncrypted)
            : null
          : defaultFallback.smtpPass ?? null,
        apiKey: sys
          ? sys.apiKeyEncrypted
            ? decryptSecret(sys.apiKeyEncrypted)
            : null
          : defaultFallback.apiKey ?? null,
        level: "LEVEL_1",
        fromDomain: effectiveFromEmail.split("@")[1] || "picity.vn",
        invitationSubject: s.invitationSubject,
        invitationBodyHtml: s.invitationBodyHtml,
        reminderSubject: s.reminderSubject,
        reminderBodyHtml: s.reminderBodyHtml,
        thankYouSubject: s.thankYouSubject,
        thankYouBodyHtml: s.thankYouBodyHtml,
      };
    }

    const fromDomain = s.fromEmail.split("@")[1] || "picity.vn";
    return {
      id: s.id,
      tenantId: s.tenantId,
      providerType: (s.providerType as EmailProviderType) || "SMTP",
      fromName: s.fromName,
      fromEmail: s.fromEmail,
      replyTo: s.replyTo,
      smtpHost: s.smtpHost,
      smtpPort: s.smtpPort,
      smtpUser: s.smtpUser,
      smtpPass: s.smtpPassEncrypted ? decryptSecret(s.smtpPassEncrypted) : null,
      apiKey: s.apiKeyEncrypted ? decryptSecret(s.apiKeyEncrypted) : null,
      level: "LEVEL_1",
      fromDomain,
      invitationSubject: s.invitationSubject,
      invitationBodyHtml: s.invitationBodyHtml,
      reminderSubject: s.reminderSubject,
      reminderBodyHtml: s.reminderBodyHtml,
      thankYouSubject: s.thankYouSubject,
      thankYouBodyHtml: s.thankYouBodyHtml,
    };
  }

  // 3. Check SYSTEM scope
  const sys = await getSystemRow();
  if (sys) {
    const fromDomain = sys.fromEmail.split("@")[1] || "picity.vn";
    return {
      id: sys.id,
      tenantId: null,
      providerType: (sys.providerType as EmailProviderType) || "SMTP",
      fromName: sys.fromName,
      fromEmail: sys.fromEmail,
      replyTo: sys.replyTo,
      smtpHost: sys.smtpHost,
      smtpPort: sys.smtpPort,
      smtpUser: sys.smtpUser,
      smtpPass: sys.smtpPassEncrypted ? decryptSecret(sys.smtpPassEncrypted) : null,
      apiKey: sys.apiKeyEncrypted ? decryptSecret(sys.apiKeyEncrypted) : null,
      level: "LEVEL_1",
      fromDomain,
      invitationSubject: sys.invitationSubject,
      invitationBodyHtml: sys.invitationBodyHtml,
      reminderSubject: sys.reminderSubject,
      reminderBodyHtml: sys.reminderBodyHtml,
      thankYouSubject: sys.thankYouSubject,
      thankYouBodyHtml: sys.thankYouBodyHtml,
    };
  }

  return defaultFallback;
}

/**
 * Dispatches email using resolved provider adapter.
 */
export async function sendEmailWithProvider(
  options: SendEmailOptions,
  settings: EmailSettingsResolved
): Promise<SendEmailResult> {
  const provider = settings.providerType;

  // If in test environment or provider is MOCK
  if (provider === "MOCK" || process.env.NODE_ENV === "test") {
    return sendViaMock(options, settings.fromDomain);
  }

  switch (provider) {
    case "SMTP":
      return sendViaSmtp(
        options,
        {
          host: settings.smtpHost || "localhost",
          port: settings.smtpPort || 587,
          user: settings.smtpUser || undefined,
          pass: settings.smtpPass || undefined,
        },
        settings.fromDomain
      );

    case "RESEND":
      if (!settings.apiKey) {
        return {
          success: false,
          errorMessage: "Resend API key is missing",
          provider: "RESEND",
          fromDomain: settings.fromDomain,
        };
      }
      return sendViaResend(options, settings.apiKey, settings.fromDomain);

    case "SENDGRID":
      if (!settings.apiKey) {
        return {
          success: false,
          errorMessage: "SendGrid API key is missing",
          provider: "SENDGRID",
          fromDomain: settings.fromDomain,
        };
      }
      return sendViaSendGrid(options, settings.apiKey, settings.fromDomain);

    case "SES":
      return sendViaSes(
        options,
        {
          smtpHost: settings.smtpHost || undefined,
          smtpPort: settings.smtpPort || undefined,
          smtpUser: settings.smtpUser || undefined,
          smtpPass: settings.smtpPass || undefined,
        },
        settings.fromDomain
      );

    case "BREVO":
      return sendViaBrevo(options, settings.apiKey || "", settings.fromDomain);

    default:
      return {
        success: false,
        errorMessage: `Unsupported email provider: ${provider}`,
        provider,
        fromDomain: settings.fromDomain,
      };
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
  customCardBuffer?: Buffer; // For testing or pre-rendered cards
  emailLogId?: string; // Pre-created QUEUED email_logs row ID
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

  // 1. Load registration
  const regList = await db
    .select()
    .from(schema.registrations)
    .where(eq(schema.registrations.id, registrationId))
    .limit(1);

  if (regList.length === 0) {
    throw new Error(`Registration not found: ${registrationId}`);
  }
  const reg = regList[0];

  // 2. Load event
  const eventList = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, reg.eventId))
    .limit(1);

  if (eventList.length === 0) {
    throw new Error(`Event not found for registration: ${reg.eventId}`);
  }
  const event = eventList[0];

  // Load auxiliary data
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

  // 3. Resolve effective event domain & email settings (§17.9, §19.1)
  const effectiveDomain = await getEffectiveEventDomainInfo(event.id, event.slug);
  const emailSettings = await resolveEmailSettings(
    reg.tenantId,
    effectiveDomain.activePrimaryDomainId
  );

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

  // Template variables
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

  // 4. Compose email according to type
  if (type === "INVITATION") {
    // Mandatory PNG card buffer (§19.1)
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
      // If card buffer is missing, email INVITATION MUST fail (§19.1)
      const errorMsg = "Missing mandatory invitation card attachment (Thiep-moi-<ticketCode>.png)";
      const failedSubject = `Thiệp mời: ${event.name} — Mã vé ${reg.ticketCode || ""}`;
      const nowIso = new Date().toISOString();

      if (activeLogId) {
        await db
          .update(schema.emailLogs)
          .set({
            fromDomain: emailSettings.fromDomain,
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
    // THANK_YOU
    const subject = emailSettings.thankYouSubject
      ? renderTemplate(emailSettings.thankYouSubject, vars)
      : `Cảm ơn bạn đã tham dự: ${event.name}`;
    const html = emailSettings.thankYouBodyHtml
      ? renderTemplate(emailSettings.thankYouBodyHtml, vars)
      : `<p>Kính gửi ${escapeHtml(reg.fullName)}, cảm ơn Quý khách đã tham dự sự kiện ${escapeHtml(event.name)}.</p>`;
    const text = `Kính gửi ${reg.fullName}, cảm ơn Quý khách đã tham dự sự kiện ${event.name}.`;
    emailPayload = { subject, html, text, attachments: [] };
  }

  // Ensure an email_logs QUEUED record exists before attempting provider delivery (§8.4)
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
        subject: emailPayload.subject,
        status: "QUEUED",
        sentBy,
        reminderOffsetHours: reminderOffsetHours || null,
      })
      .returning({ id: schema.emailLogs.id });
    activeLogId = queuedRow.id;
  }

  const isPublicHttps = (u?: string | null) =>
    Boolean(u && u.startsWith("https://") && !u.includes("localhost") && !u.includes("127.0.0.1"));
  const inlineImageUrl = isPublicHttps(reg.invitationImageUrl)
    ? reg.invitationImageUrl!
    : reg.ticketCode && isPublicHttps(effectiveDomain.baseUrl)
      ? `${effectiveDomain.baseUrl.replace(/\/$/, "")}/api/public/tickets/${reg.ticketCode}/image`
      : undefined;

  // 5. Send via provider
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
      inlineImageUrl,
    },
    emailSettings
  );

  // 6. Update email_logs status QUEUED -> SENT / FAILED (§8.4)
  const completedAt = new Date().toISOString();
  await db
    .update(schema.emailLogs)
    .set({
      fromDomain: sendResult.fromDomain,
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
