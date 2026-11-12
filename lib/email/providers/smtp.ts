import nodemailer from "nodemailer";
import { SendEmailOptions, SendEmailResult } from "../types";

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  secure?: boolean;
}

export async function sendViaSmtp(
  options: SendEmailOptions,
  config: SmtpConfig,
  fromDomain: string
): Promise<SendEmailResult> {
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure ?? config.port === 465,
      auth:
        config.user && config.pass
          ? {
              user: config.user,
              pass: config.pass,
            }
          : undefined,
      tls: {
        rejectUnauthorized: false,
      },
    });

    const mailAttachments = (options.attachments || []).map((att) => ({
      filename: att.filename,
      content: att.content,
      contentType: att.contentType,
      cid: att.cid,
      disposition: att.disposition || (att.cid ? "inline" : "attachment"),
    }));

    const info = await transporter.sendMail({
      from: `"${options.fromName.replace(/"/g, "")}" <${options.fromEmail}>`,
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
    return {
      success: false,
      errorMessage: error.message || "Lỗi gửi email qua SMTP",
      provider: "SMTP",
      fromDomain,
    };
  }
}
