export type EmailProviderType = "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO" | "MOCK";

export type EmailType = "INVITATION" | "REMINDER" | "THANK_YOU" | "REJECTION";

export type EmailDeliveryKind = "SYSTEM_CRITICAL" | "SYSTEM_NOTICE" | "EVENT";
export type EmailRouteType = "SYSTEM" | "TENANT" | "DOMAIN" | "FALLBACK";
export type CustomEmailStatus = "OFF" | "UNVERIFIED" | "ACTIVE" | "DEGRADED";

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  cid?: string;
  disposition?: "attachment" | "inline";
}

export interface SendEmailOptions {
  to: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
  timeoutMs?: number;
}

export type EmailProviderErrorCategory =
  | "SSRF_BLOCKED"
  | "INVALID_CONFIG"
  | "TLS_REQUIRED"
  | "AUTH_REJECTED"
  | "TIMEOUT"
  | "HARD_ERROR"
  | "UNKNOWN";

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  errorMessage?: string;
  errorCategory?: EmailProviderErrorCategory;
  provider: EmailProviderType;
  fromDomain: string;
}

export interface EmailSettingsResolved {
  id?: string;
  tenantId?: string | null;
  providerType: EmailProviderType;
  fromName: string;
  fromEmail: string;
  replyTo?: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpPass?: string | null;
  apiKey?: string | null;
  level: "LEVEL_1" | "LEVEL_2";
  fromDomain: string;
  invitationSubject: string;
  invitationBodyHtml: string;
  reminderSubject: string;
  reminderBodyHtml: string;
  thankYouSubject?: string | null;
  thankYouBodyHtml?: string | null;
  route?: EmailRouteType;
  fallbackReason?: string | null;
  customEmailStatus?: CustomEmailStatus;
  fallbackToSystem?: boolean;
  misconfiguredError?: string | null;
}

export interface ResolvedEmailRoute {
  route: EmailRouteType;
  kind: EmailDeliveryKind;
  identity: "SYSTEM_CRITICAL" | "EVENT_DEFAULT" | "TENANT_CUSTOM" | "DOMAIN_CUSTOM";
  credentials: EmailSettingsResolved;
  from: {
    name: string;
    email: string;
    replyTo: string | null;
  };
  fallbackReason: string | null;
  fallbackToSystem: boolean;
  customEmailStatus: CustomEmailStatus;
  misconfiguredError: string | null;
}
