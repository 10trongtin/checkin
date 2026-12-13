import { SendEmailOptions, SendEmailResult } from "../types";
import {
  buildHttpFetchOptions,
  classifyHttpStatusError,
  handleHttpFetchException,
} from "./http-helper";

/**
 * Sends transactional email via Brevo API v3 (/v3/smtp/email).
 */
export async function sendViaBrevo(
  options: SendEmailOptions,
  apiKey: string,
  fromDomain: string
): Promise<SendEmailResult> {
  if (!apiKey) {
    return {
      success: false,
      errorMessage: "Thiếu Brevo API key (api-key)",
      errorCategory: "INVALID_CONFIG",
      provider: "BREVO",
      fromDomain,
    };
  }

  try {
    const standardAttachments = (options.attachments || []).filter(
      (att) => att.disposition !== "inline"
    );
    const effectiveAttachments =
      standardAttachments.length > 0 ? standardAttachments : options.attachments || [];

    const formattedAttachments = effectiveAttachments.map((att) => ({
      name: att.filename,
      content: att.content.toString("base64"),
    }));

    const payload: Record<string, unknown> = {
      sender: {
        name: options.fromName.replace(/[<>"]/g, "").trim() || "Ban Tổ Chức Sự Kiện",
        email: options.fromEmail,
      },
      to: [{ email: options.to }],
      replyTo: { email: options.replyTo || options.fromEmail },
      subject: options.subject,
      htmlContent: options.html,
      textContent: options.text,
    };

    if (formattedAttachments.length > 0) {
      payload.attachment = formattedAttachments;
    }

    const response = await fetch(
      "https://api.brevo.com/v3/smtp/email",
      buildHttpFetchOptions({
        timeoutMs: options.timeoutMs,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "api-key": apiKey,
        },
        body: JSON.stringify(payload),
      })
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const msg = data.message || `Brevo API error (${response.status})`;
      return {
        success: false,
        errorMessage: msg,
        errorCategory: classifyHttpStatusError(response.status, msg),
        provider: "BREVO",
        fromDomain,
      };
    }

    return {
      success: true,
      messageId: data.messageId,
      provider: "BREVO",
      fromDomain,
    };
  } catch (error: any) {
    return handleHttpFetchException(error, "BREVO", fromDomain, "Lỗi kết nối tới Brevo API");
  }
}
