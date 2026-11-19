import nodemailer from "nodemailer";
import { EmailProviderErrorCategory, SendEmailOptions, SendEmailResult } from "../types";
import {
  DEFAULT_SMTP_TIMEOUT_MS,
  resolveSafePublicSmtpEndpoint,
  SmtpSecurityError,
  type SmtpDnsLookupFn,
} from "./smtp-security";

export interface SmtpTransportLike {
  sendMail(mailOptions: Record<string, any>): Promise<{ messageId?: string }>;
  verify?(): Promise<unknown>;
  close?(): void;
}

export type SmtpTransportFactory = (transportConfig: Record<string, any>) => SmtpTransportLike;

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  secure?: boolean;
  timeoutMs?: number;
  dnsLookup?: SmtpDnsLookupFn;
  transportFactory?: SmtpTransportFactory;
}

function classifySmtpError(err: any): { category: EmailProviderErrorCategory; message: string } {
  if (err instanceof SmtpSecurityError) {
    return {
      category: err.code === "SSRF_BLOCKED_HOST" ? "SSRF_BLOCKED" : "INVALID_CONFIG",
      message: err.message,
    };
  }
  const msg = String(err?.message || "Lỗi gửi email qua SMTP");
  const lower = msg.toLowerCase();
  const code = String(err?.code || "").toUpperCase();
  const responseCode = Number(err?.responseCode || 0);

  if (
    code === "ETIMEDOUT" ||
    code === "ESOCKETTIMEDOUT" ||
    lower.includes("timeout") ||
    lower.includes("timed out")
  ) {
    return {
      category: "TIMEOUT",
      message: `Hết thời gian chờ kết nối máy chủ gửi thư: ${msg}`,
    };
  }

  if (
    lower.includes("starttls") ||
    lower.includes("does not support tls") ||
    lower.includes("tls") ||
    lower.includes("certificate") ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT"
  ) {
    return {
      category: "TLS_REQUIRED",
      message: `Máy chủ không đáp ứng kết nối mã hoá TLS/STARTTLS an toàn: ${msg}`,
    };
  }

  if (
    code === "EAUTH" ||
    responseCode === 535 ||
    responseCode === 534 ||
    responseCode === 530 ||
    lower.includes("authentication") ||
    lower.includes("invalid login") ||
    lower.includes("auth")
  ) {
    return {
      category: "AUTH_REJECTED",
      message: `Máy chủ từ chối xác thực tài khoản/mật khẩu gửi thư (${responseCode || code || "EAUTH"}).`,
    };
  }

  return {
    category: "HARD_ERROR",
    message: msg,
  };
}

function buildPinnedTransportConfig(
  endpoint: Awaited<ReturnType<typeof resolveSafePublicSmtpEndpoint>>,
  config: SmtpConfig
): Record<string, any> {
  return {
    // Connect directly to validated public IP (prevents DNS rebinding at connect time, E-07)
    host: endpoint.resolvedIp,
    port: endpoint.port,
    secure: endpoint.secure,
    // Enforce TLS/STARTTLS strictly before sending AUTH credentials (E-08)
    requireTLS: true,
    connectionTimeout: endpoint.timeoutMs,
    greetingTimeout: endpoint.timeoutMs,
    socketTimeout: endpoint.timeoutMs,
    tls: {
      servername: endpoint.hostname,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    },
    auth:
      config.user && config.pass
        ? {
            user: config.user,
            pass: config.pass,
          }
        : undefined,
  };
}

/**
 * Verifies public-IP/DNS/port/TLS connectivity & SMTP auth WITHOUT sending any email
 * (used by daily system healthcheck and 15-min DEGRADED probe).
 */
export async function verifySmtpConnection(config: SmtpConfig): Promise<{
  success: boolean;
  errorMessage?: string;
  errorCategory?: EmailProviderErrorCategory;
  resolvedIp?: string;
}> {
  let transporter: SmtpTransportLike | null = null;
  try {
    const endpoint = await resolveSafePublicSmtpEndpoint(config.host, config.port, {
      dnsLookup: config.dnsLookup,
      timeoutMs: config.timeoutMs ?? DEFAULT_SMTP_TIMEOUT_MS,
    });
    const factory =
      config.transportFactory || ((cfg) => nodemailer.createTransport(cfg) as unknown as SmtpTransportLike);
    transporter = factory(buildPinnedTransportConfig(endpoint, config));

    if (typeof transporter.verify === "function") {
      await transporter.verify();
    }
    return { success: true, resolvedIp: endpoint.resolvedIp };
  } catch (error: any) {
    const classified = classifySmtpError(error);
    return {
      success: false,
      errorMessage: classified.message,
      errorCategory: classified.category,
    };
  } finally {
    try {
      transporter?.close?.();
    } catch {
      // Ignore socket close error
    }
  }
}

export async function sendViaSmtp(
  options: SendEmailOptions,
  config: SmtpConfig,
  fromDomain: string
): Promise<SendEmailResult> {
  let transporter: SmtpTransportLike | null = null;
  try {
    const endpoint = await resolveSafePublicSmtpEndpoint(config.host, config.port, {
      dnsLookup: config.dnsLookup,
      timeoutMs: options.timeoutMs ?? config.timeoutMs ?? DEFAULT_SMTP_TIMEOUT_MS,
    });

    const factory =
      config.transportFactory || ((cfg) => nodemailer.createTransport(cfg) as unknown as SmtpTransportLike);
    transporter = factory(buildPinnedTransportConfig(endpoint, config));

    const mailAttachments = (options.attachments || []).map((att) => ({
      filename: att.filename,
      content: att.content,
      contentType: att.contentType,
      cid: att.cid,
      disposition: att.disposition || (att.cid ? "inline" : "attachment"),
    }));

    const info = await transporter.sendMail({
      from: `"${options.fromName.replace(/["\r\n]/g, "")}" <${options.fromEmail}>`,
      to: options.to,
      replyTo: options.replyTo || options.fromEmail,
      subject: options.subject,
      html: options.html,
      text: options.text,
      attachments: mailAttachments,
    });

    return {
      success: true,
      messageId: info.messageId,
      provider: "SMTP",
      fromDomain,
    };
  } catch (error: any) {
    const classified = classifySmtpError(error);
    return {
      success: false,
      errorMessage: classified.message,
      errorCategory: classified.category,
      provider: "SMTP",
      fromDomain,
    };
  } finally {
    try {
      transporter?.close?.();
    } catch {
      // Ignore socket close error
    }
  }
}
