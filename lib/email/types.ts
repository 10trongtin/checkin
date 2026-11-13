export type EmailProviderType = "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO" | "MOCK";

export type EmailType = "INVITATION" | "REMINDER" | "THANK_YOU" | "REJECTION";

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  cid?: string; // Content-ID for inline images (e.g. cid:invitation-preview)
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
  inlineImageUrl?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  errorMessage?: string;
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
}
